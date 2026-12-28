/** Runs before the first paint, so a saved theme doesn't flash. */
export const themeScript = `(function(c){c.add("js");try{var t=localStorage.getItem("docpine-theme");if(t==="dark"||t==="light")c.add(t)}catch(e){}})(document.documentElement.classList)`
