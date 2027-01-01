// Robots that read whole sites for AI models and send us next to nobody. They opened 2,900
// pages in 12 hours (2027-01-01), each one computing time of Vercel's free 4 hours a month.
// The home, the stores and the plain lists stay open to them. Not named here, so not
// touched: Google, Bing, ChatGPT's search (OAI-SearchBot), the previews of a shared link.
const AI_READERS = ["GPTBot", "meta-webindexer", "meta-externalagent"];

export default function robots() {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://prosforespantou.gr";
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/admin"],
      },
      {
        userAgent: AI_READERS,
        allow: "/",
        disallow: ["/api/", "/admin", "/offer/", "/item/", "/search", "/deals?", "/catalog?"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
