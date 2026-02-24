# Specification: URL Metadata Extractor

## 1. Project Overview
A server-side rendered (SSR) web application that takes a URL as input and returns SEO metadata (OpenGraph, Twitter Cards, etc.). The application is optimized for the Edge and runs entirely on Cloudflare Workers using React Router v7.

## 2. Tech Stack
- **Framework:** React Router v7 (Framework Mode / Vite)
- **Deployment:** Cloudflare Workers
- **Adapter:** `@react-router/cloudflare`
- **Styling:** Tailwind CSS
- **Parsing Logic:** `cheerio` (optimized for worker) or `html-rewriter`
- **Validation:** `zod`
- **Language:** TypeScript

## 3. Core Functionality

### 3.1 Metadata Extraction Engine
The core logic will reside in a React Router `action` function to ensure fetching happens on the server (Cloudflare Worker) to bypass CORS.

- **Input:** A valid URL string via a POST request.
- **Validation:** 
    - Must be a valid URL format.
    - Must use `http` or `https` protocols.
    - SSRF Protection: Prevent requests to internal IP ranges.
- **Extraction Targets:**
    - `title` (from `<title>` or `og:title`)
    - `description` (from `meta[name="description"]` or `og:description`)
    - `image` (from `og:image` or `twitter:image`)
    - `favicon` (from `link[rel="icon"]`)
    - `siteName` (from `og:site_name`)

### 3.2 User Interface
- **Hero Section:** Clean input field for the URL.
- **Loading State:** Progress indicator or skeleton screen while the worker fetches data.
- **Result Card:** A visual preview mimicking a social media share card.
- **Raw Data View:** A toggleable JSON view of the extracted properties.

## 4. Technical Configuration

### 4.1 React Router Config (`react-router.config.ts`)
```ts
import type { Config } from "@react-router/dev/config";

export default {
  ssr: true,
  // Ensure we use the Cloudflare adapter
  // Target environment is Cloudflare Workers
} satisfies Config;
```

### 4.2 Cloudflare Wrangler (`wrangler.jsonc`)
- **Compatibility Date:** "2024-11-01" or later.
- **Compatibility Flags:** `["nodejs_compat"]` (Needed for some parsing libraries).
- **Main Entry:** `./build/server/index.js` (After build).

## 5. Implementation Roadmap

### Phase 1: Setup
- Initialize project: `npx create-react-router@latest` (Select Cloudflare Workers template).
- Install dependencies: `npm install cheerio zod`.
- Setup Tailwind CSS.

### Phase 2: Server-Side Logic (The Action)
- Create a route `app/routes/_index.tsx`.
- Implement an `action` function:
    1. Parse the request body for the `url`.
    2. Perform `fetch(url)` with a real-browser `User-Agent`.
    3. Use `cheerio` to load the HTML.
    4. Map the meta tags to a clean JSON object.
    5. Handle errors (404, invalid URL, timeouts) gracefully.

### Phase 3: Frontend Development
- Build a `<Form method="post">` component.
- Use `useActionData()` to receive metadata.
- Use `useNavigation()` to manage the loading/submitting state.

### Phase 4: Optimization
- Implement a timeout for the `fetch` request (e.g., 8 seconds) so the Worker doesn't hang.
- Basic image proxy/fallback logic for broken `og:image` links.

## 6. Deployment Strategy
1. **Build:** `npm run build` (This generates the Vite build for Cloudflare).
2. **Local Test:** `npx wrangler dev` to test the worker locally.
3. **Deploy:** `npx wrangler deploy` to push to your Cloudflare account.

## 7. Success Criteria
- The app successfully extracts data from major sites (GitHub, YouTube, Wikipedia).
- The app handles URLs that don't have OpenGraph tags by falling back to standard HTML tags.
- Deployment to `*.workers.dev` is fully functional.
