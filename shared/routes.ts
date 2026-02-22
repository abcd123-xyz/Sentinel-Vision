import { z } from 'zod';
import { insertVideoSchema, insertThreatSchema, videos, threats } from './schema';

export const errorSchemas = {
  validation: z.object({
    message: z.string(),
    field: z.string().optional(),
  }),
  notFound: z.object({
    message: z.string(),
  }),
  internal: z.object({
    message: z.string(),
  }),
};

export const api = {
  videos: {
    list: {
      method: 'GET' as const,
      path: '/api/videos' as const,
      responses: {
        200: z.array(z.custom<typeof videos.$inferSelect>()),
      },
    },
    get: {
      method: 'GET' as const,
      path: '/api/videos/:id' as const,
      responses: {
        200: z.custom<typeof videos.$inferSelect & { threats: (typeof threats.$inferSelect)[] }>(),
        404: errorSchemas.notFound,
      },
    },
    // Upload uses multipart/form-data
    upload: {
      method: 'POST' as const,
      path: '/api/videos/upload' as const,
      responses: {
        201: z.custom<typeof videos.$inferSelect>(),
        400: errorSchemas.validation,
      },
    },
  },
  threats: {
    list: {
      method: 'GET' as const,
      path: '/api/threats' as const,
      responses: {
        200: z.array(z.custom<typeof threats.$inferSelect & { video: typeof videos.$inferSelect }>()),
      },
    },
    investigate: {
      method: 'PATCH' as const,
      path: '/api/threats/:id/investigate' as const,
      input: z.object({ isInvestigated: z.boolean() }),
      responses: {
        200: z.custom<typeof threats.$inferSelect>(),
        404: errorSchemas.notFound,
      },
    },
  },
  analytics: {
    get: {
      method: 'GET' as const,
      path: '/api/analytics' as const,
      responses: {
        200: z.object({
          threatsOverTime: z.array(z.object({ date: z.string(), count: z.number() })),
          threatTypes: z.array(z.object({ type: z.string(), count: z.number() })),
          severityBreakdown: z.array(z.object({ severity: z.string(), count: z.number() }))
        }),
      }
    }
  }
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}

export const ws = {
  send: {
    message: z.object({ content: z.string() }),
  },
  receive: {
    threatAlert: z.object({
      id: z.number(),
      videoId: z.number(),
      type: z.string(),
      severity: z.string(),
      confidence: z.number(),
      timestamp: z.number(),
      description: z.string()
    }),
    videoProgress: z.object({
      videoId: z.number(),
      progress: z.number(),
      status: z.string()
    })
  },
};

export type VideoResponse = z.infer<typeof api.videos.get.responses[200]>;
export type ThreatResponse = z.infer<typeof api.threats.list.responses[200]>[number];
