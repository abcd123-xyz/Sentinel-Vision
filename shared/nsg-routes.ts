import { z } from 'zod';

// Enhanced API routes for NSG-specific features
export const nsgRoutes = {
  // Watchlist management
  watchlist: {
    list: {
      path: '/api/watchlist',
      method: 'GET' as const,
      response: z.array(z.object({
        id: z.number(),
        name: z.string(),
        alias: z.string().optional(),
        threatLevel: z.enum(['low', 'medium', 'high', 'critical']),
        photo: z.string().optional(),
        notes: z.string().optional(),
        addedAt: z.string(),
        lastSeen: z.string().optional(),
        isActive: z.boolean()
      }))
    },
    add: {
      path: '/api/watchlist',
      method: 'POST' as const,
      body: z.object({
        name: z.string(),
        alias: z.string().optional(),
        threatLevel: z.enum(['low', 'medium', 'high', 'critical']),
        notes: z.string().optional()
      }),
      response: z.object({
        id: z.number(),
        success: z.boolean(),
        message: z.string()
      })
    },
    update: {
      path: '/api/watchlist/:id',
      method: 'PUT' as const,
      body: z.object({
        name: z.string().optional(),
        alias: z.string().optional(),
        threatLevel: z.enum(['low', 'medium', 'high', 'critical']).optional(),
        notes: z.string().optional(),
        isActive: z.boolean().optional()
      }),
      response: z.object({
        success: z.boolean(),
        message: z.string()
      })
    },
    delete: {
      path: '/api/watchlist/:id',
      method: 'DELETE' as const,
      response: z.object({
        success: z.boolean(),
        message: z.string()
      })
    }
  },

  // Restricted zones management
  zones: {
    list: {
      path: '/api/zones',
      method: 'GET' as const,
      response: z.array(z.object({
        id: z.number(),
        name: z.string(),
        coordinates: z.array(z.array(z.number())),
        threatLevel: z.enum(['medium', 'high', 'critical']),
        description: z.string().optional(),
        isActive: z.boolean(),
        createdAt: z.string()
      }))
    },
    add: {
      path: '/api/zones',
      method: 'POST' as const,
      body: z.object({
        name: z.string(),
        coordinates: z.array(z.array(z.number())),
        threatLevel: z.enum(['medium', 'high', 'critical']),
        description: z.string().optional()
      }),
      response: z.object({
        id: z.number(),
        success: z.boolean(),
        message: z.string()
      })
    },
    update: {
      path: '/api/zones/:id',
      method: 'PUT' as const,
      body: z.object({
        name: z.string().optional(),
        coordinates: z.array(z.array(z.number())).optional(),
        threatLevel: z.enum(['medium', 'high', 'critical']).optional(),
        description: z.string().optional(),
        isActive: z.boolean().optional()
      }),
      response: z.object({
        success: z.boolean(),
        message: z.string()
      })
    },
    delete: {
      path: '/api/zones/:id',
      method: 'DELETE' as const,
      response: z.object({
        success: z.boolean(),
        message: z.string()
      })
    }
  },

  // Incident management
  incidents: {
    list: {
      path: '/api/incidents',
      method: 'GET' as const,
      query: z.object({
        status: z.enum(['open', 'investigating', 'resolved', 'closed']).optional(),
        severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
        assignedTo: z.string().optional()
      }).optional(),
      response: z.array(z.object({
        id: z.number(),
        title: z.string(),
        description: z.string(),
        severity: z.enum(['low', 'medium', 'high', 'critical']),
        status: z.enum(['open', 'investigating', 'resolved', 'closed']),
        assignedTo: z.string().optional(),
        createdBy: z.string(),
        createdAt: z.string(),
        resolvedAt: z.string().optional(),
        relatedThreats: z.array(z.number()).optional(),
        actionsTaken: z.string().optional()
      }))
    },
    create: {
      path: '/api/incidents',
      method: 'POST' as const,
      body: z.object({
        title: z.string(),
        description: z.string(),
        severity: z.enum(['low', 'medium', 'high', 'critical']),
        assignedTo: z.string().optional(),
        relatedThreats: z.array(z.number()).optional()
      }),
      response: z.object({
        id: z.number(),
        success: z.boolean(),
        message: z.string()
      })
    },
    update: {
      path: '/api/incidents/:id',
      method: 'PUT' as const,
      body: z.object({
        title: z.string().optional(),
        description: z.string().optional(),
        severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
        status: z.enum(['open', 'investigating', 'resolved', 'closed']).optional(),
        assignedTo: z.string().optional(),
        actionsTaken: z.string().optional()
      }),
      response: z.object({
        success: z.boolean(),
        message: z.string()
      })
    },
    get: {
      path: '/api/incidents/:id',
      method: 'GET' as const,
      response: z.object({
        id: z.number(),
        title: z.string(),
        description: z.string(),
        severity: z.enum(['low', 'medium', 'high', 'critical']),
        status: z.enum(['open', 'investigating', 'resolved', 'closed']),
        assignedTo: z.string().optional(),
        createdBy: z.string(),
        createdAt: z.string(),
        resolvedAt: z.string().optional(),
        relatedThreats: z.array(z.number()).optional(),
        actionsTaken: z.string().optional()
      })
    }
  },

  // System monitoring and status
  system: {
    status: {
      path: '/api/system/status',
      method: 'GET' as const,
      response: z.object({
        activeVideos: z.number(),
        totalThreats: z.number(),
        criticalThreats: z.number(),
        mlServiceStatus: z.enum(['online', 'offline']),
        voiceAssistantActive: z.boolean(),
        watchlistSize: z.number(),
        systemHealth: z.object({
          cpu: z.number(),
          memory: z.number(),
          disk: z.number()
        }),
        lastUpdate: z.string()
      })
    },
    logs: {
      path: '/api/system/logs',
      method: 'GET' as const,
      query: z.object({
        level: z.enum(['info', 'warning', 'error', 'critical']).optional(),
        component: z.string().optional(),
        limit: z.number().optional(),
        offset: z.number().optional()
      }).optional(),
      response: z.array(z.object({
        id: z.number(),
        level: z.enum(['info', 'warning', 'error', 'critical']),
        message: z.string(),
        component: z.string(),
        userId: z.string().optional(),
        metadata: z.record(z.any()).optional(),
        timestamp: z.string()
      }))
    },
    health: {
      path: '/api/system/health',
      method: 'GET' as const,
      response: z.object({
        status: z.enum(['healthy', 'degraded', 'unhealthy']),
        services: z.object({
          database: z.enum(['online', 'offline']),
          mlService: z.enum(['online', 'offline']),
          voiceAssistant: z.enum(['active', 'inactive', 'error'])
        }),
        uptime: z.number(),
        version: z.string()
      })
    }
  },

  // Enhanced threat management
  threats: {
    investigate: {
      path: '/api/threats/:id/investigate',
      method: 'POST' as const,
      body: z.object({
        actionTaken: z.string(),
        falsePositive: z.boolean().optional()
      }),
      response: z.object({
        success: z.boolean(),
        message: z.string()
      })
    },
    batch: {
      path: '/api/threats/batch',
      method: 'POST' as const,
      body: z.object({
        threatIds: z.array(z.number()),
        action: z.enum(['investigate', 'dismiss', 'escalate']),
        notes: z.string().optional()
      }),
      response: z.object({
        success: z.boolean(),
        processed: z.number(),
        message: z.string()
      })
    },
    analytics: {
      path: '/api/threats/analytics',
      method: 'GET' as const,
      query: z.object({
        timeRange: z.enum(['24h', '7d', '30d', '90d']).optional(),
        groupBy: z.enum(['type', 'severity', 'source']).optional()
      }).optional(),
      response: z.object({
        summary: z.object({
          total: z.number(),
          bySeverity: z.record(z.number()),
          byType: z.record(z.number()),
          trends: z.array(z.object({
            date: z.string(),
            count: z.number()
          }))
        }),
        topThreats: z.array(z.object({
          type: z.string(),
          count: z.number(),
          avgConfidence: z.number()
        }))
      })
    }
  },

  // Voice assistant control
  voice: {
    start: {
      path: '/api/voice/start',
      method: 'POST' as const,
      response: z.object({
        success: z.boolean(),
        message: z.string()
      })
    },
    stop: {
      path: '/api/voice/stop',
      method: 'POST' as const,
      response: z.object({
        success: z.boolean(),
        message: z.string()
      })
    },
    status: {
      path: '/api/voice/status',
      method: 'GET' as const,
      response: z.object({
        active: z.boolean(),
        lastCommand: z.string().optional(),
        commandCount: z.number()
      })
    }
  },

  // Batch processing for archived footage
  batch: {
    process: {
      path: '/api/batch/process',
      method: 'POST' as const,
      body: z.object({
        videoIds: z.array(z.number()),
        priority: z.enum(['low', 'medium', 'high', 'critical']).optional()
      }),
      response: z.object({
        batchId: z.string(),
        success: z.boolean(),
        message: z.string()
      })
    },
    status: {
      path: '/api/batch/:batchId/status',
      method: 'GET' as const,
      response: z.object({
        batchId: z.string(),
        status: z.enum(['pending', 'processing', 'complete', 'failed']),
        progress: z.number(),
        totalVideos: z.number(),
        processedVideos: z.number(),
        results: z.array(z.object({
          videoId: z.number(),
          status: z.string(),
          threatsFound: z.number()
        }))
      })
    }
  }
};

// Helper function to build URLs with parameters
export function buildNsgUrl(route: { path: string }, params?: Record<string, string | number>): string {
  let url = route.path;
  
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url = url.replace(`:${key}`, String(value));
    });
  }
  
  return url;
}