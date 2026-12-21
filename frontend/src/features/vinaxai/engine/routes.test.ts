// @vitest-environment jsdom
/**
 * /vinaxai opens VinaX AI; the old /VinaXAI spelling lands there. The
 * router ignores case unless told otherwise, so these routes are
 * case-sensitive: without that, /VinaXAI's redirect would also catch
 * /vinaxai and loop.
 */
import { describe, expect, it } from 'vitest';
import { matchRoutes, type RouteObject } from 'react-router-dom';
import { router } from '@/router';

const leaf = (path: string): RouteObject | undefined => {
  const m = matchRoutes(router.routes, path);
  return m ? m[m.length - 1].route : undefined;
};

describe('VinaX AI routes', () => {
  it('/vinaxai and /vinaxai/c/:id are the chat page', () => {
    expect(leaf('/vinaxai')?.path).toBe('vinaxai');
    expect(leaf('/vinaxai/c/abc')?.path).toBe('vinaxai/c/:id');
  });
  it('/vinaxai/artifacts is the artifacts gallery', () => {
    expect(leaf('/vinaxai/artifacts')?.path).toBe('vinaxai/artifacts');
  });
  it('/vinaxai/tasks is the scheduled tasks page, on the same lazy page', () => {
    expect(leaf('/vinaxai/tasks')?.path).toBe('vinaxai/tasks');
    expect(leaf('/vinaxai/tasks')?.element).toEqual(leaf('/vinaxai')?.element);
  });

  it('/vinaxai/projects and /vinaxai/project/:projectId are the chat page too', () => {
    expect(leaf('/vinaxai/projects')?.path).toBe('vinaxai/projects');
    expect(leaf('/vinaxai/project/abc')?.path).toBe('vinaxai/project/:projectId');
    expect(leaf('/vinaxai/project/abc')?.element).toEqual(leaf('/vinaxai')?.element);
  });
  it('/VinaXAI is a redirect to /vinaxai, and only that exact spelling', () => {
    const r = leaf('/VinaXAI');
    expect(r?.path).toBe('/VinaXAI');
    expect((r?.element as { props?: { to?: string } })?.props?.to).toBe('/vinaxai');
    expect(leaf('/VinaXAI/old/link')?.path).toBe('/VinaXAI/*');
  });
});
