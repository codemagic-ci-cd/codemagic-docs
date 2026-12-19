---
title: Build logs API
description: Follow a build's logs live while it runs
weight: 3
---

Use the build logs stream to show your users a build's logs while the build runs, step by step, as the Codemagic UI does. The stream sends [server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events) over one long-lived HTTP request. For the events, their data and the stream's limits, see **Follow build logs** in the **Builds** section of the [Codemagic REST API documentation](https://codemagic.io/api/v3/schema#tag/builds).

## Endpoint

| **Endpoint**                                                       | **Description**                         |
|--------------------------------------------------------------------|-----------------------------------------|
| `GET https://logs.codemagic.io/v3/builds/{build_id}/logs/stream`   | Follow a build's step logs as events.   |

The stream is served from `logs.codemagic.io`, not from the host of the other API endpoints. Requests are authenticated with the `x-auth-token` header. See the [Authentication](/rest-api/codemagic-rest-api#authentication) section for how to get your API token.

The stream starts at the build's first step. For a running build, the events follow the build live. For a finished build, the stream sends the stored logs and ends.

## Follow a build with curl

{{< highlight bash "style=paraiso-dark">}}
curl -N \
  -H "x-auth-token: $CM_API_TOKEN" \
  "https://logs.codemagic.io/v3/builds/$BUILD_ID/logs/stream"
{{< /highlight>}}

`-N` turns off curl's buffering, so each event is printed as soon as it arrives. Each step sends a `step_started` event, its log in `output` events and a `step_finished` event. The stream ends with a `build_finished` event. While a step prints nothing, the server sends a `: heartbeat` comment line, so a quiet build can be told from a dropped connection:

{{< highlight bash "style=paraiso-dark">}}
retry: 3000

id: 6b22f47d625d4c6c3d5a2e99:0
event: step_started
data: {"step_id":"6b22f47d625d4c6c3d5a2e99"}

id: 6b22f47d625d4c6c3d5a2e99:27
event: output
data: {"step_id":"6b22f47d625d4c6c3d5a2e99","text":"Preparing build machine...\n"}

: heartbeat

id: 6b22f47d625d4c6c3d5a2e99:end
event: step_finished
data: {"step_id":"6b22f47d625d4c6c3d5a2e99","status":"success"}

id: end
event: build_finished
data: {"status":"finished"}
{{< /highlight>}}

A step's `text` is HTML, with secret values masked and ANSI colours turned into `<span>` tags. A part can end inside a tag, so join a step's parts before you render them.

## Follow a build from your server

The browser's `EventSource` cannot send the `x-auth-token` header, and your API token must not reach your users' browsers. Follow the stream from your server and pass the logs on to your users. This Node.js example uses the [eventsource](https://www.npmjs.com/package/eventsource) package, version 3 or later:

{{< highlight javascript "style=paraiso-dark">}}
import { EventSource } from 'eventsource'

const logs = {}
const events = new EventSource(`https://logs.codemagic.io/v3/builds/${buildId}/logs/stream`, {
  fetch: (input, init) =>
    fetch(input, {
      ...init,
      headers: { ...init.headers, 'x-auth-token': process.env.CM_API_TOKEN },
    }),
})

events.addEventListener('step_started', (event) => {
  const { step_id } = JSON.parse(event.data)
  logs[step_id] = ''
  console.log(`Step ${step_id} started`)
})

events.addEventListener('output', (event) => {
  const { step_id, text } = JSON.parse(event.data)
  logs[step_id] += text
})

events.addEventListener('step_finished', (event) => {
  const { step_id, status } = JSON.parse(event.data)
  console.log(`Step ${step_id} ended: ${status}`)
})

events.addEventListener('build_finished', (event) => {
  console.log(`Build ended: ${JSON.parse(event.data).status}`)
  events.close()
})
{{< /highlight>}}

## Resume after a dropped connection

Every event has an `id`. When the connection drops, connect again with the last `id` you received in the `Last-Event-ID` header. The stream continues right after that event, with no event missed or repeated. Treat the ids as opaque values.

`EventSource` clients, such as the one above, reconnect and send `Last-Event-ID` by themselves. With curl, send the header yourself:

{{< highlight bash "style=paraiso-dark">}}
curl -N \
  -H "x-auth-token: $CM_API_TOKEN" \
  -H "Last-Event-ID: $LAST_EVENT_ID" \
  "https://logs.codemagic.io/v3/builds/$BUILD_ID/logs/stream"
{{< /highlight>}}

A connection is closed after a time limit even if the build is still running. Reconnect with the last `id` to follow a longer build. Connecting with the `id` of `build_finished` returns `204 No Content`, which stops an `EventSource` client from reconnecting.
