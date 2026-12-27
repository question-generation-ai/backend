import puppeteer from 'puppeteer';
import fs from 'fs';
import {
  deckHandout,
  escapeText,
  paperBody,
  printHtml,
  PDFOptions,
  QuestionData,
} from './academicPaper';
export type { PDFOptions, QuestionData } from './academicPaper';

export class HtmlPdfService {
  private static async renderPdf(html: string, label: string): Promise<Buffer> {
    // Preserve configured or bundled Chromium. Windows dev machines may
    // have skipped the Puppeteer download but already have Chrome.
    const useSystemChrome =
      process.platform === 'win32' &&
      !process.env.PUPPETEER_EXECUTABLE_PATH &&
      !fs.existsSync(puppeteer.executablePath());
    const browser = await puppeteer.launch({
      headless: true,
      ...(useSystemChrome ? { channel: 'chrome' as const } : {}),
      args: process.platform === 'win32' ? [] : ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle0' });
      return Buffer.from(
        await page.pdf({
          format: 'A4',
          printBackground: true,
          preferCSSPageSize: true,
          displayHeaderFooter: true,
          headerTemplate: '<span></span>',
          footerTemplate:
            '<div style="width:100%;margin:0 17mm 5mm;border-top:.5pt solid #aaa;padding-top:4pt;font:8pt Arial;color:#444;display:flex;justify-content:space-between"><span style="max-width:80%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
            escapeText(label) +
            '</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>',
          margin: { top: '12mm', right: '17mm', bottom: '18mm', left: '17mm' },
        }),
      );
    } finally {
      await browser.close();
    }
  }

  static generateDeckPDF(...args: Parameters<typeof deckHandout>) {
    return this.renderPdf(deckHandout(...args), args[0]);
  }

  static generateQuestionPDF(questions: QuestionData[], options: PDFOptions = {}) {
    return this.renderPdf(
      printHtml(paperBody(questions, options)),
      [options.subject, options.chapter || options.title].filter(Boolean).join(' · '),
    );
  }

  static generateAnswerKeyPDF(questions: QuestionData[], options: PDFOptions = {}) {
    return this.renderPdf(
      printHtml(paperBody(questions, options, true)),
      [options.subject, options.chapter, 'Answer Key'].filter(Boolean).join(' · '),
    );
  }
}
