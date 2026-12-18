---
id: "dc532f7d-e076-4611-ba6d-7cbcbdeb0dde"
type: "adr"
label: "Asset store may be a folder"
alternatives: "An S3 emulator for the example: one more program to install. Pictures as data URLs in the fields: no content-hash key, and large meta.json files."
consequences: "The casino example keeps its pictures as SVG text in its folder assets, and works offline. Binary files in the repository are still refused by cms check, so a folder inside it fits drawings as text; photographs need object storage or a folder outside git."
context: "The example has to show pictures without a cloud account, and the Studio could upload an asset but never show one. The CLI already reads a folder as a store."
date: "2026-12-16"
decision: "assets.store names an S3 bucket (s3://bucket/prefix) or a folder relative to the repository. Both keep an asset under its content-hash key. The Studio Helper reads an asset from either by GET /api/assets/<key> with the session token, only for a key of 64 hex digits and an extension. The Studio shows pictures only through an image element, so that a script in an SVG never runs."
status: "accepted"
---
