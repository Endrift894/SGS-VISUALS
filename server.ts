import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RECIPIENT_EMAIL = 'sgsvisuals44@gmail.com';
const ALLOWED_SERVICES = new Set([
  'Website Design & Development',
  'Custom Business Software',
  'AI & Automation Solutions',
  'Business Websites',
  'E-commerce Websites',
  'Custom Web Applications',
  'Custom Business Management Software',
  'Billing and Inventory Systems',
  'UI/UX Design',
  'AI-Powered Solutions',
  'Business Process Automation',
  'Custom Digital Solutions',
  'Website Development',
]);

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const rateLimitMap = new Map<string, RateLimitEntry>();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 10;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  if (entry.count >= RATE_MAX_REQUESTS) {
    return true;
  }
  entry.count += 1;
  return false;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function isValidFormspreeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'formspree.io' &&
      parsed.pathname.startsWith('/f/')
    );
  } catch {
    return false;
  }
}

async function createApp() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const resendReady = Boolean(process.env.RESEND_API_KEY?.trim());
    const formspreeRaw = process.env.FORMSPREE_ENDPOINT?.trim() || '';
    const formspreeReady = isValidFormspreeUrl(formspreeRaw);

    res.json({
      status: 'ok',
      emailConfigured: resendReady || formspreeReady,
    });
  });

  app.post('/api/contact', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Too many inquiries sent recently. Please wait a few minutes or message us on WhatsApp.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const name = sanitizeString(body?.name, 120);
    const business = sanitizeString(body?.business, 150);
    const email = sanitizeString(body?.email, 160);
    const country = sanitizeString(body?.country, 100);
    const service = sanitizeString(body?.service, 80);
    const budget = sanitizeString(body?.budget, 80);
    const description = sanitizeString(body?.description, 3000);

    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    if (!name || !emailValid || !country || !ALLOWED_SERVICES.has(service) || !description) {
      res.status(400).json({
        ok: false,
        error: 'Please complete all required fields with a valid email address and service.',
      });
      return;
    }

    const resendKey = process.env.RESEND_API_KEY?.trim();
    const resendFrom =
      process.env.RESEND_FROM_EMAIL?.trim() || 'SGS VISUALS <onboarding@resend.dev>';
    const formspreeEndpoint = process.env.FORMSPREE_ENDPOINT?.trim() || '';

    if (resendKey) {
      try {
        const subject = `New Project Inquiry — ${service} (${name})`;
        const textBody = [
          `New inquiry submitted via SGS VISUALS portfolio`,
          ``,
          `Name: ${name}`,
          `Business: ${business || 'Not provided'}`,
          `Email: ${email}`,
          `Country: ${country}`,
          `Service Required: ${service}`,
          `Project Budget (USD): ${budget || 'Not specified'}`,
          ``,
          `Project Description:`,
          description,
        ].join('\n');

        const htmlBody = `
          <div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.6;">
            <h2 style="margin-bottom: 12px;">New Project Inquiry — SGS VISUALS</h2>
            <p><strong>Name:</strong> ${escapeHtml(name)}</p>
            <p><strong>Business Name:</strong> ${escapeHtml(business || 'Not provided')}</p>
            <p><strong>Email:</strong> ${escapeHtml(email)}</p>
            <p><strong>Country:</strong> ${escapeHtml(country)}</p>
            <p><strong>Service Required:</strong> ${escapeHtml(service)}</p>
            <p><strong>Project Budget (USD):</strong> ${escapeHtml(budget || 'Not specified')}</p>
            <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
            <p><strong>Project Description:</strong></p>
            <p style="white-space: pre-wrap;">${escapeHtml(description)}</p>
          </div>
        `;

        const resendResponse = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: resendFrom,
            to: [RECIPIENT_EMAIL],
            reply_to: email,
            subject,
            text: textBody,
            html: htmlBody,
          }),
        });

        if (!resendResponse.ok) {
          const errorPayload = await resendResponse.text();
          console.error('Resend delivery failed:', resendResponse.status, errorPayload);
          res.status(502).json({
            ok: false,
            error:
              'Automated email delivery failed. Please use the direct email or WhatsApp option below.',
          });
          return;
        }

        res.status(200).json({
          ok: true,
          delivered: true,
          provider: 'resend',
        });
        return;
      } catch (err) {
        console.error('Resend network error:', err);
        res.status(502).json({
          ok: false,
          error:
            'Unable to reach email service right now. Please use WhatsApp or direct email below.',
        });
        return;
      }
    }

    if (formspreeEndpoint && isValidFormspreeUrl(formspreeEndpoint)) {
      try {
        const fsResponse = await fetch(formspreeEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            name,
            business: business || 'Not provided',
            email,
            country,
            service,
            budget: budget || 'Not specified',
            description,
            _replyto: email,
            _subject: `SGS VISUALS Inquiry — ${service} (${name})`,
          }),
        });

        if (!fsResponse.ok) {
          res.status(502).json({
            ok: false,
            error:
              'Formspree rejected the submission. Please verify the Formspree endpoint or contact us directly.',
          });
          return;
        }

        res.status(200).json({
          ok: true,
          delivered: true,
          provider: 'formspree',
        });
        return;
      } catch (err) {
        console.error('Formspree network error:', err);
        res.status(502).json({
          ok: false,
          error: 'Unable to reach Formspree right now. Please use WhatsApp or direct email below.',
        });
        return;
      }
    }

    res.status(202).json({
      ok: true,
      delivered: false,
      reason: 'email_provider_unconfigured',
    });
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`SGS VISUALS server running on http://0.0.0.0:${port}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
