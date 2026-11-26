/** Whether the page shows the dark theme (the `.dark` class on <html>). */
export function isDarkPage(): boolean {
  return document.documentElement.classList.contains("dark");
}

/**
 * Calls `onChange` whenever the page switches between light and dark, whoever
 * switched it (the Appearance switch, the system, the sun). Returns a function
 * that stops watching.
 */
export function watchDarkClass(onChange: (dark: boolean) => void): () => void {
  let last = isDarkPage();
  const observer = new MutationObserver(() => {
    const dark = isDarkPage();
    if (dark !== last) {
      last = dark;
      onChange(dark);
    }
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}
