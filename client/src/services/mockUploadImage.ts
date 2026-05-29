export async function mockUploadImage(file: File): Promise<string> {
  await new Promise((resolve) => window.setTimeout(resolve, 500));

  const safeFileName = encodeURIComponent(file.name.replace(/\s+/g, "-"));
  return `https://example.com/mock-campus-safety/${Date.now()}-${safeFileName}`;
}
