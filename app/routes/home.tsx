import { Form, useActionData, useNavigation } from "react-router";
import { z } from "zod";
import * as cheerio from "cheerio";
import { useState, useCallback } from "react";

const urlSchema = z
  .string()
  .url("Must be a valid URL")
  .refine(
    (url) => {
      try {
        const parsed = new URL(url);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Must use http or https protocol" },
  );

const INTERNAL_IP_PATTERNS = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
  /^::1$/,
  /^localhost$/,
  /^0\./,
  /^169\.254\./,
];

function isInternalIP(hostname: string): boolean {
  return INTERNAL_IP_PATTERNS.some((pattern) => pattern.test(hostname));
}

export interface Metadata {
  title?: string;
  description?: string;
  image?: string;
  favicon?: string;
  siteName?: string;
  url?: string;
}

export async function action({ request }: { request: Request }) {
  const formData = await request.formData();
  const urlInput = formData.get("url");

  if (!urlInput || typeof urlInput !== "string") {
    return { error: "URL is required" };
  }

  const validation = urlSchema.safeParse(urlInput);
  if (!validation.success) {
    return { error: validation.error.issues[0].message };
  }

  const url = validation.data;

  try {
    const parsedUrl = new URL(url);
    if (isInternalIP(parsedUrl.hostname)) {
      return { error: "Cannot fetch internal URLs" };
    }
  } catch {
    return { error: "Invalid URL format" };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });

    if (!response.ok) {
      return {
        error: `Failed to fetch: ${response.status} ${response.statusText}`,
      };
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    const metadata: Metadata = {
      url,
    };

    const title =
      $('meta[property="og:title"]').attr("content") ||
      $('meta[name="twitter:title"]').attr("content") ||
      $("title").text() ||
      undefined;

    const description =
      $('meta[property="og:description"]').attr("content") ||
      $('meta[name="twitter:description"]').attr("content") ||
      $('meta[name="description"]').attr("content") ||
      undefined;

    const image =
      $('meta[property="og:image"]').attr("content") ||
      $('meta[name="twitter:image"]').attr("content") ||
      $('meta[property="og:image:url"]').attr("content") ||
      undefined;

    const favicon =
      $('link[rel="icon"]').attr("href") ||
      $('link[rel="shortcut icon"]').attr("href") ||
      $('link[rel="apple-touch-icon"]').attr("href") ||
      undefined;

    const siteName = $('meta[property="og:site_name"]').attr("content");

    if (title) metadata.title = title.trim();
    if (description) metadata.description = description.trim();
    if (image) metadata.image = image;
    if (favicon) metadata.favicon = favicon;
    if (siteName) metadata.siteName = siteName.trim();

    const processedMetadata = {
      ...metadata,
      image: metadata.image ? new URL(metadata.image, url).href : undefined,
      favicon: metadata.favicon
        ? new URL(metadata.favicon, url).href
        : undefined,
    };

    return { metadata: processedMetadata };
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      return { error: "Request timed out (8 seconds)" };
    }
    return {
      error: `Failed to fetch URL: ${e instanceof Error ? e.message : "Unknown error"}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function meta() {
  return [
    { title: "Metadata Extractor" },
    { name: "description", content: "Extract SEO metadata from any URL" },
  ];
}

export default function Home() {
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const showRawData = actionData && "metadata" in actionData;
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const copyToClipboard = useCallback((text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1500);
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 text-white">
      <div className="container mx-auto px-4 py-16 max-w-2xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold mb-4 bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
            Metadata Extractor
          </h1>
          <p className="text-slate-400">
            Extract OpenGraph, Twitter Cards, and SEO metadata from any URL
          </p>
        </div>

        <Form method="post" className="mb-8">
          <div className="flex gap-3">
            <input
              type="text"
              name="url"
              placeholder="Enter URL (e.g., https://github.com)"
              className="flex-1 px-4 py-3 rounded-lg bg-slate-700 border border-slate-600 focus:border-blue-500 focus:outline-none text-white placeholder-slate-400"
              required
            />
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:cursor-not-allowed rounded-lg font-medium transition-colors"
            >
              {isSubmitting ? "Extracting..." : "Extract"}
            </button>
          </div>
        </Form>

        {actionData && "error" in actionData && (
          <div className="mb-6 p-4 bg-red-900/50 border border-red-700 rounded-lg text-red-200">
            {actionData.error}
          </div>
        )}

        {isSubmitting && (
          <div className="mb-6 p-8 bg-slate-800 rounded-lg flex items-center justify-center">
            <div className="animate-spin h-8 w-8 border-4 border-blue-500 border-t-transparent rounded-full" />
          </div>
        )}

        {actionData && "metadata" in actionData && actionData.metadata && (
          <>
            <div className="grid gap-3 mb-6">
              {[
                {
                  label: "Title",
                  value: actionData.metadata.title,
                  key: "title",
                },
                {
                  label: "Description",
                  value: actionData.metadata.description,
                  key: "description",
                },
                {
                  label: "Image URL",
                  value: actionData.metadata.image,
                  key: "image",
                },
                {
                  label: "Site Name",
                  value: actionData.metadata.siteName,
                  key: "siteName",
                },
                { label: "URL", value: actionData.metadata.url, key: "url" },
                {
                  label: "Favicon",
                  value: actionData.metadata.favicon,
                  key: "favicon",
                },
              ].map(
                ({ label, value, key }) =>
                  value && (
                    <div
                      key={key}
                      className="bg-slate-800 rounded-lg p-4 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">
                          {label}
                        </p>
                        <p className="text-sm text-white break-all">{value}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(value, key)}
                        className="shrink-0 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded text-xs font-medium transition-colors flex items-center gap-1.5"
                      >
                        {copiedField === key ? (
                          <>
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M5 13l4 4L19 7"
                              />
                            </svg>
                            Copied!
                          </>
                        ) : (
                          <>
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                              />
                            </svg>
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  ),
              )}
            </div>

            <div className="bg-slate-800 rounded-lg overflow-hidden">
              <div className="px-4 py-3 flex items-center justify-between">
                <span className="font-medium">Raw JSON</span>
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      JSON.stringify(actionData.metadata, null, 2),
                      "json",
                    )
                  }
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded text-xs font-medium transition-colors flex items-center gap-1.5"
                >
                  {copiedField === "json" ? (
                    <>
                      <svg
                        className="w-3.5 h-3.5"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M5 13l4 4L19 7"
                        />
                      </svg>
                      Copied!
                    </>
                  ) : (
                    <>
                      <svg
                        className="w-3.5 h-3.5"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                        />
                      </svg>
                      Copy JSON
                    </>
                  )}
                </button>
              </div>
              <pre className="px-4 pb-4 text-sm text-slate-300 overflow-x-auto">
                {JSON.stringify(actionData.metadata, null, 2)}
              </pre>
            </div>

            <div className="bg-slate-800 rounded-lg overflow-hidden mb-6">
              <div className="aspect-video relative bg-slate-700">
                {actionData.metadata.image ? (
                  <img
                    src={actionData.metadata.image}
                    alt={actionData.metadata.title || "Preview"}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-500">
                    No image available
                  </div>
                )}
              </div>
              <div className="p-5">
                {actionData.metadata.siteName && (
                  <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">
                    {actionData.metadata.siteName}
                  </p>
                )}
                <h2 className="text-xl font-semibold mb-2 text-white">
                  {actionData.metadata.title || "No title"}
                </h2>
                {actionData.metadata.description && (
                  <p className="text-slate-300 text-sm line-clamp-3">
                    {actionData.metadata.description}
                  </p>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
