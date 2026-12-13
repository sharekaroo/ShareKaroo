import express, { Request, Response } from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getMapsApiKey(): string | null {
  const key = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
  if (!key || key === 'MY_GOOGLE_MAPS_API_KEY') {
    return null;
  }
  return key;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_BASE64_IMAGE_CHARS = 10_500_000;

function parseBase64Part(input: string): { mimeType: string; data: string } | null {
  if (!input || typeof input !== 'string' || input.length > MAX_BASE64_IMAGE_CHARS) {
    return null;
  }
  const match = input.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/);
  if (match) {
    const mimeType = match[1].toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      return null;
    }
    return { mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType, data: match[2] };
  }
  if (/^[A-Za-z0-9+/=]+$/.test(input)) {
    return { mimeType: 'image/jpeg', data: input };
  }
  return null;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);

  app.use((_req: Request, res: Response, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
    next();
  });

  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'sharekaroo-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/maps-status', (_req: Request, res: Response) => {
    res.json({
      hasServerKey: Boolean(getMapsApiKey()),
    });
  });

  // AI-driven Biometric & Document Verification Endpoint (Gemini 4 Hydrogen)
  app.post('/api/verify-identity', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured on the server. Configure GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const { documentImage, selfieImage, documentType, claimedName } = req.body as {
        documentImage?: string;
        selfieImage?: string;
        documentType?: string;
        claimedName?: string;
      };

      const docPart = documentImage ? parseBase64Part(documentImage) : null;
      if (!docPart) {
        res.status(400).json({ error: 'A valid government ID or passport image is required.' });
        return;
      }

      const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [
        {
          inlineData: {
            mimeType: docPart.mimeType,
            data: docPart.data,
          },
        },
      ];

      const selfiePart = selfieImage ? parseBase64Part(selfieImage) : null;
      if (selfiePart) {
        parts.push({
          inlineData: {
            mimeType: selfiePart.mimeType,
            data: selfiePart.data,
          },
        });
      }

      const safeDocType =
        typeof documentType === 'string' && documentType.trim()
          ? documentType.trim().slice(0, 60)
          : 'Government ID';
      const safeClaimedName =
        typeof claimedName === 'string' && claimedName.trim()
          ? claimedName.trim().slice(0, 80)
          : 'Unknown';

      parts.push({
        text: `Analyze the uploaded identity document (${safeDocType})` +
          `${selfiePart ? ' and the second live biometric selfie image' : ''}. ` +
          `Claimed account name: "${safeClaimedName}". ` +
          `Assess document visual authenticity, readability, absence of obvious tampering, ` +
          `and if a selfie is provided, evaluate biometric facial consistency and liveness cues. ` +
          `Return a concise, objective KYC verification assessment.`,
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'You are an international KYC document and biometric verification analyst. Evaluate objectively without hallucinating unreadable fields. Keep summary under 280 characters.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verified: {
                type: Type.BOOLEAN,
                description: 'True only if the image appears to be a genuine legible identity document and biometric selfie matches (when provided).',
              },
              confidenceScore: {
                type: Type.INTEGER,
                description: 'Confidence score from 0 to 100.',
              },
              biometricMatch: {
                type: Type.BOOLEAN,
                description: 'True if selfie matches the document portrait or if document portrait is clear when selfie omitted.',
              },
              documentTypeDetected: {
                type: Type.STRING,
                description: 'Detected document category (e.g., Passport, National ID, Driver License, Unrecognized).',
              },
              summary: {
                type: Type.STRING,
                description: 'Short objective explanation of the verification outcome.',
              },
            },
            required: ['verified', 'confidenceScore', 'biometricMatch', 'documentTypeDetected', 'summary'],
          },
        },
      });

      const raw = (response.text || '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (error) {
      console.error('Identity verification error:', error);
      res.status(500).json({
        error: 'Identity verification could not be completed right now.',
      });
    }
  });

  // Cross-Border Multi-Language Post Translation Endpoint
  app.post('/api/translate', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Translation requires GEMINI_API_KEY configured on the server.',
        });
        return;
      }

      const { text, targetLanguage } = req.body as { text?: unknown; targetLanguage?: unknown };
      if (
        typeof text !== 'string' ||
        typeof targetLanguage !== 'string' ||
        !text.trim() ||
        !targetLanguage.trim()
      ) {
        res.status(400).json({ error: 'Valid text and targetLanguage strings are required.' });
        return;
      }

      const safeLang = targetLanguage.trim().slice(0, 32);
      const safeText = text.slice(0, 2000);

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Translate the following social media post naturally into ${safeLang}. Preserve tone, hashtags, and place names. Return only the translated text:\n\n${safeText}`,
      });

      res.json({
        translatedText: (response.text || safeText).trim(),
      });
    } catch (error) {
      console.error('Translation error:', error);
      res.status(500).json({
        error: 'Translation service is temporarily unavailable.',
      });
    }
  });

  // Google Places API (New) Nearby Search Proxy (avoids CF1 CORS issues)
  app.post('/api/places/nearby', async (req: Request, res: Response) => {
    try {
      const apiKey = getMapsApiKey();
      if (!apiKey) {
        res.status(503).json({
          error: 'Google Maps API key is not configured on the server.',
          code: 'MAPS_KEY_MISSING',
        });
        return;
      }

      const { lat, lng, radius = 3000, includedTypes, languageCode = 'en' } = req.body as {
        lat?: unknown;
        lng?: unknown;
        radius?: unknown;
        includedTypes?: unknown;
        languageCode?: unknown;
      };

      if (
        typeof lat !== 'number' ||
        typeof lng !== 'number' ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        res.status(400).json({ error: 'Valid latitude (-90..90) and longitude (-180..180) are required.' });
        return;
      }

      const safeRadius =
        typeof radius === 'number' && Number.isFinite(radius)
          ? Math.min(Math.max(radius, 200), 50000)
          : 3000;
      const safeLanguageCode =
        typeof languageCode === 'string' && languageCode.trim()
          ? languageCode.trim().slice(0, 12)
          : 'en';

      const fieldMask = [
        'places.id',
        'places.displayName',
        'places.formattedAddress',
        'places.location',
        'places.primaryType',
        'places.primaryTypeDisplayName',
        'places.rating',
        'places.userRatingCount',
        'places.googleMapsUri',
      ].join(',');

      const payload: Record<string, unknown> = {
        maxResultCount: 15,
        rankPreference: 'DISTANCE',
        languageCode: safeLanguageCode,
        locationRestriction: {
          circle: {
            center: { latitude: lat, longitude: lng },
            radius: safeRadius,
          },
        },
      };

      if (Array.isArray(includedTypes) && includedTypes.length > 0) {
        payload.includedTypes = includedTypes
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 10)
          .map((item) => item.trim().slice(0, 48));
      }

      const upstream = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': fieldMask,
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
        body: JSON.stringify(payload),
      });

      const data = await upstream.json();
      if (!upstream.ok) {
        res.status(upstream.status).json(data);
        return;
      }

      res.json({ places: data.places || [] });
    } catch (error) {
      console.error('Places nearby proxy error:', error);
      res.status(500).json({
        error: 'Failed to fetch nearby places.',
      });
    }
  });

  // Google Places API (New) Text Search Proxy for any City, Island, or Village
  app.post('/api/places/search', async (req: Request, res: Response) => {
    try {
      const apiKey = getMapsApiKey();
      if (!apiKey) {
        res.status(503).json({
          error: 'Google Maps API key is not configured on the server.',
          code: 'MAPS_KEY_MISSING',
        });
        return;
      }

      const { textQuery, languageCode = 'en' } = req.body as {
        textQuery?: unknown;
        languageCode?: unknown;
      };

      if (typeof textQuery !== 'string' || !textQuery.trim()) {
        res.status(400).json({ error: 'textQuery is required.' });
        return;
      }

      const safeTextQuery = textQuery.trim().slice(0, 200);
      const safeLanguageCode =
        typeof languageCode === 'string' && languageCode.trim()
          ? languageCode.trim().slice(0, 12)
          : 'en';

      const fieldMask = [
        'places.id',
        'places.displayName',
        'places.formattedAddress',
        'places.location',
        'places.primaryType',
        'places.primaryTypeDisplayName',
        'places.rating',
        'places.userRatingCount',
        'places.googleMapsUri',
      ].join(',');

      const upstream = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': fieldMask,
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
        body: JSON.stringify({
          textQuery: safeTextQuery,
          maxResultCount: 12,
          languageCode: safeLanguageCode,
        }),
      });

      const data = await upstream.json();
      if (!upstream.ok) {
        res.status(upstream.status).json(data);
        return;
      }

      res.json({ places: data.places || [] });
    } catch (error) {
      console.error('Places text search proxy error:', error);
      res.status(500).json({
        error: 'Failed to search places.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      plugins: [
        {
          name: 'safe-vite-client-transport',
          enforce: 'post',
          transform(code, id) {
            const cleanId = id.split('?')[0].replace(/\\/g, '/');
            if (cleanId.endsWith('/vite/dist/client/client.mjs')) {
              let patched = code
                .replace(
                  'else throw new SendBeforeConnectError("send was called before connect");',
                  'else return;'
                )
                .replace(
                  'else throw new SendBeforeConnectError("invoke was called before connect");',
                  'else return undefined;'
                );
              if (hmrDisabled) {
                patched = patched.replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket connection disabled when DISABLE_HMR=true */'
                );
              }
              return { code: patched, map: null };
            }
            if (
              cleanId.includes('pwa-entry-point-loaded') ||
              code.includes("import.meta.hot.send('vite-pwa-plugin:dev-ready')")
            ) {
              return {
                code: code.replace(
                  "import.meta.hot.send('vite-pwa-plugin:dev-ready');",
                  "if (import.meta.hot) { Promise.resolve(import.meta.hot.send('vite-pwa-plugin:dev-ready')).catch(() => {}); }"
                ),
                map: null,
              };
            }
          },
        },
      ],
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: hmrDisabled ? false : { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
        forwardConsole: hmrDisabled ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use((_req: Request, res: Response, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      next();
    });
    app.use(
      express.static(distPath, {
        maxAge: '1y',
        immutable: true,
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ShareKaroo server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ShareKaroo server:', err);
  process.exit(1);
});
