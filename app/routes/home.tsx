import { Form, useActionData, useNavigation } from "react-router";
import { z } from "zod";
import * as cheerio from "cheerio";
import { useState, useCallback, useEffect } from "react";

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
  const [storedMetadata, setStoredMetadata] = useState<Metadata | null>(null);
  const [editedDescription, setEditedDescription] = useState<string>("");

  useEffect(() => {
    const saved = localStorage.getItem("metadata");
    if (saved) {
      try {
        setStoredMetadata(JSON.parse(saved));
      } catch {
        localStorage.removeItem("metadata");
      }
    }
  }, []);

  useEffect(() => {
    if (actionData && "metadata" in actionData && actionData.metadata) {
      setStoredMetadata(actionData.metadata);
      setEditedDescription(actionData.metadata.description || "");
      localStorage.setItem("metadata", JSON.stringify(actionData.metadata));
    }
  }, [actionData]);

  const clearMetadata = useCallback(() => {
    setStoredMetadata(null);
    localStorage.removeItem("metadata");
  }, []);

  const currentMetadata =
    (actionData && "metadata" in actionData && actionData.metadata) ||
    storedMetadata;

  const copyToClipboard = useCallback((text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1500);
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 text-gray-900">
      <div className="container mx-auto px-4 py-16 max-w-2xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold mb-4 bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
            Metadata Extractor
          </h1>
          <p className="text-gray-600">
            Extract OpenGraph, Twitter Cards, and SEO metadata from any URL
          </p>
        </div>

        <Form method="post" className="mb-8">
          <div className="flex gap-3">
            <input
              type="text"
              name="url"
              placeholder="Enter URL (e.g., https://github.com)"
              className="flex-1 px-4 py-3 rounded-lg bg-white border border-gray-300 focus:border-blue-500 focus:outline-none text-gray-900 placeholder-gray-400"
              required
            />
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 disabled:cursor-not-allowed rounded-lg font-medium transition-colors text-white"
            >
              {isSubmitting ? "Extracting..." : "Extract"}
            </button>
            {storedMetadata && (
              <button
                type="button"
                onClick={clearMetadata}
                className="px-4 py-3 bg-gray-200 hover:bg-gray-300 rounded-lg font-medium transition-colors text-gray-700"
              >
                Clear
              </button>
            )}
          </div>
        </Form>

        {actionData && "error" in actionData && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
            {actionData.error}
          </div>
        )}

        {isSubmitting && (
          <div className="mb-6 p-8 bg-white rounded-lg flex items-center justify-center">
            <div className="animate-spin h-8 w-8 border-4 border-blue-500 border-t-transparent rounded-full" />
          </div>
        )}

        {currentMetadata && (
          <>
            <div className="grid gap-3 mb-6">
              {[
                {
                  label: "Title",
                  value: currentMetadata.title,
                  key: "title",
                },
                {
                  label: "Description",
                  value: editedDescription,
                  key: "description",
                  isTextarea: true,
                  onChange: (val: string) => setEditedDescription(val),
                },
                {
                  label: "Image URL",
                  value: currentMetadata.image,
                  key: "image",
                },
                {
                  label: "Site Name",
                  value: currentMetadata.siteName,
                  key: "siteName",
                },
                { label: "URL", value: currentMetadata.url, key: "url" },
                {
                  label: "Favicon",
                  value: currentMetadata.favicon,
                  key: "favicon",
                },
              ].map(
                ({ label, value, key, isTextarea, onChange }) =>
                  value && (
                    <div
                      key={key}
                      className="bg-white rounded-lg p-4 flex items-start justify-between gap-3 shadow-sm border border-gray-200"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">
                          {label}
                        </p>
                        {isTextarea ? (
                          <textarea
                            value={value}
                            onChange={(e) => onChange?.(e.target.value)}
                            className="w-full text-sm text-gray-900 break-all resize-none border border-gray-200 rounded p-2 focus:border-blue-500 focus:outline-none"
                            rows={3}
                          />
                        ) : (
                          <p className="text-sm text-gray-900 break-all">{value}</p>
                        )}
                      </div>
                      {!isTextarea && (
                        <button
                          type="button"
                          onClick={() => copyToClipboard(value, key)}
                          className="shrink-0 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 rounded text-xs font-medium transition-colors flex items-center gap-1.5"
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
                      )}
                    </div>
                  ),
              )}
            </div>

            <div className="bg-white rounded-lg overflow-hidden shadow-sm border border-gray-200">
              <div className="px-4 py-3 flex items-center justify-between">
                <span className="font-medium">Raw JSON</span>
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      JSON.stringify(
                        { ...currentMetadata, description: editedDescription },
                        null,
                        2,
                      ),
                      "json",
                    )
                  }
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded text-xs font-medium transition-colors flex items-center gap-1.5 text-white"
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
              <pre className="px-4 pb-4 text-sm text-gray-600 overflow-x-auto">
                {JSON.stringify(currentMetadata, null, 2)}
              </pre>
            </div>

            <div className="bg-white rounded-lg overflow-hidden mb-6 shadow-sm border border-gray-200">
              <div className="aspect-video relative bg-gray-100">
                {currentMetadata.image ? (
                  <img
                    src={currentMetadata.image}
                    alt={currentMetadata.title || "Preview"}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-400">
                    No image available
                  </div>
                )}
              </div>
              <div className="p-5">
                {currentMetadata.siteName && (
                  <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">
                    {currentMetadata.siteName}
                  </p>
                )}
                <h2 className="text-xl font-semibold mb-2 text-gray-900">
                  {currentMetadata.title || "No title"}
                </h2>
                {editedDescription && (
                  <p className="text-gray-600 text-sm line-clamp-3">
                    {editedDescription}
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
