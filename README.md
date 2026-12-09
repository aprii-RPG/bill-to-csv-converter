# BillSheet

BillSheet converts bills and invoices into structured CSV files. Upload PDF documents or JPG/JPEG, PNG, and WebP images; Gemini extracts the bill data and maps it to the selected CSV format.

## What the project does

- Accepts single files or batches of bill PDFs and supported images.
- Extracts invoice details and line items, with automatic, line-item, and document-summary modes.
- Lets users create and edit CSV formats, including column names and order, data types, required fields, defaults, date formatting, delimiters, and sample CSV references.
- Generates sequential item codes, starting with `ASR01` in the built-in bill format.
- Shows the source document beside extracted results so users can review and edit values.
- Supports adding or removing rows, retrying conversions, and downloading one bill or a combined CSV.

## How it works

The React and TypeScript interface handles uploads, format configuration, review, and CSV downloads. An Express server sends documents and the selected format to the Gemini API, then returns structured rows for the interface to display.

## Run locally

1. Install Node.js.
2. Install project dependencies:

   ```sh
   npm install
   ```

3. Add your Gemini API key to `.env.local`:

   ```env
   GEMINI_API_KEY=your_api_key
   ```

4. Start the development server:

   ```sh
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000).

## Deploy on Vercel

Deploy the project with Vite's production build. The functions in `api/` expose the bill conversion and schema inference endpoints alongside the static frontend. Add `GEMINI_API_KEY` in the Vercel project's Environment Variables settings, then redeploy; do not commit the key.

## Project checks

```sh
npm run lint
npm run build
```
