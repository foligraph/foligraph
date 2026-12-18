---
id: "2723c355-4ace-40f2-8987-bd6551ba0004"
type: "fitness-fn"
label: "SDK size budget"
cadence: "triggered"
characteristic: "performance-efficiency"
invocation: "automated"
measure: "rt-sdk-size"
metrics: "sdk.bundle.size{compression=gzip,minified=true} <= 10 kB"
scope: "atomic"
trigger: "pull-request"
---

The bundled client SDK (with its cache and retry) stays lightweight. Sensor rt-sdk-size bundles packages/sdk/src/index.ts as an application would (esbuild, ESM for the browser, minified), gzips it at level 9 and reports the size in kB (1 kB = 1024 B).
