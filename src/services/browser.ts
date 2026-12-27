import fs from 'fs';
import path from 'path';

export async function launchBrowser() {
  const { default: puppeteer } = await import('puppeteer');
  // Preserve configured or bundled Chromium. Windows dev machines may
  // have skipped the Puppeteer download but already have Chrome.
  const useSystemChrome =
    process.platform === 'win32' &&
    !process.env.PUPPETEER_EXECUTABLE_PATH &&
    !fs.existsSync(await puppeteer.executablePath());
  return puppeteer.launch({
    headless: true,
    ...(useSystemChrome ? { channel: 'chrome' as const } : {}),
    args: process.platform === 'win32' ? [] : ['--no-sandbox', '--disable-setuid-sandbox'],
  });
}

// Render only packaged assets. User-supplied markup must never fetch URLs.
export async function renderPng(html: string, diagram?: { code: string; theme: string }) {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on('request', request => {
      void (request.url().startsWith('data:') ? request.continue() : request.abort());
    });
    await page.setContent(html);
    if (diagram) {
      await page.addScriptTag({ path: require.resolve('mermaid/dist/mermaid.min.js') });
      await page.evaluate(async ({ code, theme }) => {
        const mermaid = (window as any).mermaid;
        mermaid.initialize({ startOnLoad: false, theme, securityLevel: 'strict' });
        const { svg } = await mermaid.render('diagram', code);
        document.querySelector('.mermaid')!.innerHTML = svg;
      }, diagram);
    } else {
      const dist = path.dirname(require.resolve('katex'));
      const css = fs.readFileSync(path.join(dist, 'katex.min.css'), 'utf8')
        .replace(/url\(fonts\/([\w.-]+)\.woff2\)/g, (_, name) => {
          const font = fs.readFileSync(path.join(dist, 'fonts', name + '.woff2'));
          return 'url(data:font/woff2;base64,' + font.toString('base64') + ')';
        });
      await page.addStyleTag({ content: css });
    }
    await page.evaluate(() => document.fonts.ready.then(() => true));
    return await page.screenshot({ type: 'png', fullPage: true, encoding: 'base64' });
  } finally {
    await browser.close();
  }
}
