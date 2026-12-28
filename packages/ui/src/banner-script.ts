export const bannerKey = "docpine-banner"

/** Runs before the first paint, so a banner that a reader closed doesn't flash. */
export const bannerScript = (text: string) =>
  // A "</script>" in the text would end the script.
  `try{if(localStorage.getItem("${bannerKey}")===${JSON.stringify(text).replaceAll("<", "\\u003c")})document.documentElement.classList.add("banner-closed")}catch(e){}`
