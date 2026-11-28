import { buildTopicsForDate, topicModelConfigured } from '@/lib/topics';
import { createTopicsBuildHandlers } from '@/lib/topics-build-route';

export const dynamic = 'force-dynamic';
export const maxDuration = 1800;

const handlers = createTopicsBuildHandlers(topicModelConfigured, buildTopicsForDate);
export const GET = handlers.GET;
export const POST = handlers.POST;
