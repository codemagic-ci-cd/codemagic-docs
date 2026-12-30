---
title: AppLaunchFlow integration
description: Export localized screenshots for Fastlane from a Codemagic workflow.
weight: 5
---

Use [AppLaunchFlow](https://www.applaunchflow.com/) to export saved screenshots as build artifacts. For example, you can check the English and German screenshots for an iOS release before running Fastlane deliver.

## Test the export without credentials

1. Add the [sample project](https://github.com/ynnickw/applaunchflow-codemagic) to Codemagic as a public Git repository.
2. Select the main branch and the **Verify screenshot export with sample data** workflow.
3. Start a build. The script serves a local test archive and checks that the extracted images match the expected files. The build log should include `Verified all fixture files.`

## Export screenshots from your own project

Copy `export.mjs` from the sample project to the root of your repository. Review the file before giving it access to secrets. Use a clean checkout and a trusted branch.

In your application settings, open **Environment variables** and create a group named `applaunchflow`. Add your project UUID as `ALF_PROJECT_ID` and a project-specific [API key](https://dashboard.applaunchflow.com/docs/api) as `ALF_API_KEY`. Mark the key as **Secret**. It needs the `exports:read` and `exports:write` scopes.

Add this workflow to your codemagic.yaml file. Use languages and device layouts already saved in the project. Creating an export counts toward the project's export allowance.

```yaml
workflows:
  store-screenshots:
    name: Export iOS screenshots
    environment:
      node: 24.12.0
      groups:
        - applaunchflow
      vars:
        ALF_FORMATS: "ios.phone.6.9"
        ALF_LANGUAGES: "en,de"
    scripts:
      - name: Export screenshots
        script: node ./export.mjs
    artifacts:
      - store-screenshots/fastlane/**/*.png
      - store-screenshots/manifest.json
```

Download the artifacts from the build summary. Check the language folders under `store-screenshots/fastlane/screenshots` before sending them to App Store Connect. For Google Play, set `ALF_FORMATS` to `android.phone` and look under `store-screenshots/fastlane/metadata/android`. The script verifies the manifest and file checksums. It stops before publishing to either store.
