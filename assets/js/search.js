const algolia = algoliasearch('27CIRMYZIB', '7e88305c04e90188508daa6c89e5f4df').initIndex('codemagic_docs_main')
const SEARCH_STOPWORDS = [
    'and',
    'the',
    'then',
    'or',
    'but',
    'for',
    'with',
    'not',
    'from',
    'this',
    'that',
    'are',
    'was',
    'has',
    'how',
    'what',
    'when',
    'where',
    'who',
    'why',
    'can',
    'use',
    'using',
    'set',
    'get',
    'its',
    'into',
    'also',
    'other',
    'next',
    'used',
]

const getBreadcrumbsHtml = (path, title) => {
    const parts = path.slice(1, -1).split('/')
    const breadcrumbs = []

    const humanizeStr = (str) => {
        const result = str.toLowerCase().replace(/[_-]+/g, ' ').trim()
        return result.charAt(0).toUpperCase() + result.slice(1)
    }

    parts.forEach((part, i) => {
        if (i < parts.length - 1) {
            if (part.includes('flutter')) breadcrumbs.push('Workflow Editor')
            else if (part.includes('yaml')) breadcrumbs.push('.YAML')
            if (part !== 'flutter' && part !== 'yaml') {
                const categoryName = document.querySelector(`[data-category-id="${part}"]`)?.innerText
                breadcrumbs.push(categoryName ?? humanizeStr(part))
            }
        } else {
            breadcrumbs.push(title ?? humanizeStr(part))
        }
    })

    return breadcrumbs.reduce((acc, cur) => `${acc}<span>${cur}</span>`, '')
}

const initSearchEvents = () => {
    const search = document.querySelector('[data-js-search')
    const searchInput = document.querySelector('[data-js-search-input')

    const closeSearch = () => {
        // mousedown is before blur, 'click' wouldn't work because after blur the icon disappears
        updateFromInput(null)
    }

    document.querySelector('[data-js-search-icon]').addEventListener('click', searchInput.focus)
    document.querySelector('[data-js-search-clear-icon]').addEventListener('mousedown', closeSearch)

    window.addEventListener('click', closeSearch)
    search.addEventListener('click', (e) => e.stopPropagation())

    searchInput.addEventListener('change keyup input', (event) => {
        if (event.target.value.trim().length) search.classList.add('search--active')
        else search.classList.remove('search--active')
    })
    searchInput.addEventListener('focusin', () => search.classList.add('search--active'))
    searchInput.addEventListener('focusout', (event) => {
        if (!event.target.value) search.classList.remove('search--active')
    })
    searchInput.addEventListener('keyup', (event) => {
        if (event.keyCode === 27) {
            // ESC
            updateFromInput(null)
            event.stopImmediatePropagation()
        }
    })
    searchInput.addEventListener(
        'keyup',
        debounce((event) => updateFromInput(event.target.value), 250),
    )

    updateFromUrl()
    window.addEventListener('popstate', updateFromUrl)
}

const updateFromInput = (query) => {
    updateUrl(query)
    updateInput(query)
    window.setTimeout(() => updateResults(query))
}

const updateFromUrl = () => {
    const params = window.location.search || ''
    const searchParams = new URLSearchParams(params)
    if (searchParams.has('q')) {
        updateInput(searchParams.get('q'))
        window.setTimeout(() => updateResults(searchParams.get('q')))
    }
}

const updateUrl = (query) =>
    window.history.pushState(
        '',
        document.title,
        window.location.toString().substring(0, window.location.toString().indexOf('?')) +
            (query ? '?q=' + encodeURIComponent(query) : ''),
    )

const updateResults = async (query) => {
    let result
    try {
        result = await getResults(query)
    } catch (error) {
        result = error
    }
    const searchResultsElement = document.getElementById('search-results')
    searchResultsElement.innerHTML = ''
    if (result) searchResultsElement.append(getResultHtml(result, query))
}

const updateInput = (query) => {
    const searchInput = document.querySelector('[data-js-search-input]')
    searchInput.value = query
    if (query === null) searchInput.blur()
    else if (query) document.querySelector('[data-js-search]').classList.add('search--active')
}

const createHtmlElement = (tag, props, children) => {
    const element = document.createElement(tag)
    if (props)
        Object.entries(props).forEach(([key, value]) => {
            element[key] = value
        })
    if (children) children.forEach((child) => child && element.appendChild(child))
    return element
}

const getResultHtml = (algoliaResultList, query) => {
    if (!algoliaResultList) return null

    if (algoliaResultList instanceof Error)
        return createHtmlElement('div', {
            className: 'no-results-message',
            innerText: 'Invalid search query: ' + algoliaResultList.message,
        })

    if (!algoliaResultList.length) {
        return createHtmlElement('div', { className: 'no-results-message' }, [
            createHtmlElement('p', { innerText: `No results matching "${query}"` }),
            createHtmlElement('p', {
                className: 'support-message',
                innerHTML:
                    "Don't see what you're looking for? <a href='https://codemagic.io/contact/'>Contact us</a> or let us know via support chat widget in <a href='https://codemagic.io/apps'>app</a>.",
            }),
        ])
    }

    const preference = window.localStorage.getItem('preferred-configuration') ?? 'yaml'
    const filteredResults = algoliaResultList.filter((result) => {
        if (preference === 'yaml') return !result.uri.startsWith('/flutter')
        if (preference === 'flutter') return !result.uri.startsWith('/yaml') && !result.uri.startsWith('/ota-updates') && !result.uri.startsWith('/rn-codepush')
        return true
    })

    if (!filteredResults.length) {
        return createHtmlElement('div', { className: 'no-results-message' }, [
            createHtmlElement('p', { innerText: `No results matching "${query}"` }),
            createHtmlElement('p', {
                className: 'support-message',
                innerHTML:
                    "Don't see what you're looking for? <a href='https://codemagic.io/contact/'>Contact us</a> or let us know via support chat widget in <a href='https://codemagic.io/apps'>app</a>.",
            }),
        ])
    }

    const tabLabel = preference === 'yaml' ? 'codemagic.yaml' : 'Workflow Editor'
    const otherTabLabel = preference === 'yaml' ? 'Workflow Editor' : 'codemagic.yaml'
    const notice = createHtmlElement('li', {
        className: 'search-tab-notice',
        innerText: `Showing results for ${tabLabel}. Switch tabs on the left to search the ${otherTabLabel} results.`,
    })

    const results = filteredResults.map((result) => {
        const subtitle = result._highlightResult?.subtitle?.value ?? ''
        const pageTitle = result._highlightResult?.title?.value ?? result.title ?? ''
        return createHtmlElement('li', null, [
            createHtmlElement('a', { href: result.uri }, [
                createHtmlElement('div', { className: 'title-row' }, [
                    createHtmlElement('p', { innerHTML: subtitle || pageTitle, className: 'title' }),
                ]),
                subtitle ? createHtmlElement('p', { innerHTML: pageTitle, className: 'subtitle' }) : null,
                createHtmlElement('p', {
                    innerHTML: getBreadcrumbsHtml(result.uri, subtitle ? result.title : null),
                    className: 'breadcrumbs',
                }),
                createHtmlElement(
                    'div',
                    { className: 'content' },
                    (result._snippetResult?.content?.value ?? result.content ?? '')
                        .split('\n')
                        .map((p) => createHtmlElement('p', { innerHTML: p })),
                ),
            ]),
        ])
    })

    const supportLink = createHtmlElement('li', { className: 'support-link' }, [
        createHtmlElement('p', {
            className: 'title',
            innerHTML:
                "Don't see what you're looking for? <a href='https://codemagic.io/contact/'>Contact us</a> or let us know via support chat widget in <a href='https://codemagic.io/apps'>app</a>.",
        }),
    ])

    return createHtmlElement('ul', null, [notice, ...results, supportLink])
}

const getResults = (query) =>
    query && query.trim().length >= 3 && !SEARCH_STOPWORDS.includes(query.trim().toLowerCase())
        ? algolia
              .search(`'${query}`, {
                  highlightPreTag: '<mark data-markjs="true">',
                  highlightPostTag: '</mark>',
              })
              .then((result) => result.hits)
        : null

const debounce = (func, wait, immediate) => {
    let timeout

    return function () {
        const context = this
        const args = arguments
        const callNow = immediate && !timeout

        clearTimeout(timeout)

        timeout = setTimeout(() => {
            timeout = null
            if (!immediate) func.apply(context, args)
        }, wait)

        if (callNow) func.apply(context, args)
    }
}

document.addEventListener('DOMContentLoaded', initSearchEvents, false)
