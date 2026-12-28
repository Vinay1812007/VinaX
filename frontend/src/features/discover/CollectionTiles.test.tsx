// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { COLLECTION_INDEXES, isCollectionPath } from '@/constants/collections';
import { COLLECTION_TILES, CollectionTiles } from './CollectionTiles';

describe('Discover: browse by year, film, composer and actor', () => {
  it('links every collection index, each an address the app opens', () => {
    render(<MemoryRouter><CollectionTiles /></MemoryRouter>);
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(COLLECTION_INDEXES.map((n) => `/${n}/`));
    for (const t of COLLECTION_TILES) expect(isCollectionPath(t.to), t.to).toBe(true);
    expect(screen.getByRole('link', { name: /Composers/ })).toBeTruthy();
  });
});
