import { defineAstroPaperConfig } from "./src/types/config";

const siteUrl = "https://xwilludelu.github.io/";
const author = "虚妄IlluDelu";

export default defineAstroPaperConfig({
  site: {
    url: siteUrl,
    title: `${author} 的个人站点`,
    description: "有些事情，想的时候总觉得自己想明白了，真要写下来，才发现其实并没有。",
    author,
    profile: siteUrl,
    ogImage: "default-og.jpg",
    lang: "en",
    timezone: "Asia/Shanghai",
    dir: "ltr",
  },
  posts: {
    perPage: 4,
    perIndex: 4,
  },
  features: {
    lightAndDarkMode: true,
    dynamicOgImage: true,
    showAbout: false,
    showArchives: true,
    showBackButton: true,
    editPost: { enabled: false },
    search: "pagefind",
    toc: true,
  },
  socials: [
    {
      name: "github",
      url: "https://github.com/XWIlluDelu",
      linkTitle: "XWIlluDelu on GitHub",
    },
  ],
  shareLinks: [
    { name: "whatsapp", url: "https://wa.me/?text=" },
    { name: "facebook", url: "https://www.facebook.com/sharer.php?u=" },
    { name: "x",        url: "https://x.com/intent/post?url=" },
    { name: "telegram", url: "https://t.me/share/url?url=" },
    { name: "pinterest", url: "https://pinterest.com/pin/create/button/?url=" },
    { name: "mail",     url: "mailto:?subject=See%20this%20post&body=" },
  ],
});
