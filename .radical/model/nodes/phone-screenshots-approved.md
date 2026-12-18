---
id: "50d15759-6c8f-407a-8d56-466fb65a35e0"
type: "requirement"
label: "Phone screenshots approved"
action: "compare each page of the website, whole, on iPhone 15 and on Pixel 7 as Playwright emulates them in Chrome, with its approved screenshot, and fail its end-to-end tests when more than 0.2 % of the pixels differ, until a person approves the new screenshots in the same pull request"
ears_type: "event-driven"
rationale: "Readers use the website on their phones, and a layout that breaks there is seldom seen by contributors who work on desktops. The two phones, iPhone 15 and Pixel 7 (one iOS-sized, one Android-sized), the pages (the home page and the page of an address that does not exist, the website's only pages today) and the 0.2 % tolerance for anti-aliasing are the model's decision. The Studio is a desktop workbench and is not compared on phones. Screenshots are approved by running Playwright with --update-snapshots and committing them; the baselines in the repository were made on macOS, and Linux baselines for CI wait for the GitHub workflow."
trigger: "a pull request changes the website"
---
