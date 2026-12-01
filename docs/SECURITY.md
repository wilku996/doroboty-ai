# Prototype data boundary

The prototype has no real authentication. Role-specific UI and local transition checks organize the scenario; anyone using the browser can inspect all stored data. Use synthetic data only.

No API keys, credentials, real CVs or private material belong in frontend source, JSON, browser storage or exports. Exports include private-in-the-UI source/recruiter notes.

Render imported text through React text nodes, validate imports with shared Zod schemas, reject unsupported versions, duplicate IDs, broken references and oversized files. Never overwrite an unreadable save automatically.

The optional Vercel interview function sends the synthetic CV, offer text and interview transcript to OpenAI with response storage disabled. The provider's data policy still applies. The function excludes unrelated application text, validates known detail IDs and checks that each excerpt appears in the latest reply. The OpenAI key is a server-side secret. The function is disabled by default. Use a protected Preview and gate public activation on request rate limits for the paid endpoint.
