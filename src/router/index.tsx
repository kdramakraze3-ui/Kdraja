import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';

export type RoutePage =
  | 'home'
  | 'discover'
  | 'details'
  | 'player'
  | 'sources'
  | 'groups'
  | 'group'
  | 'folder'
  | 'genres'
  | 'see-all'
  | 'event-hub'
  | 'announcements'
  | 'xperience-catalogs'
  | 'xperience-collection'
  | 'watchlist'
  | 'schedule'
  | 'continue-watching'
  | 'history'
  | 'connections'
  | 'addons'
  | 'settings'
  | 'watch'
  | 'catalog'
  | 'recommendations'
  | 'search'
  | 'roulette'
  | 'asian-hub';

export interface RouteParams {
  mediaType?: 'movie' | 'tv';
  id?: string;
  season?: number;
  episode?: number;
  groupId?: string;
  folderId?: string;
  catalogGroup?: string;
  catalogId?: string;
  catalogType?: 'movie' | 'series';
  collectionId?: string;
  categorySlug?: string;
  categoryId?: string;
  seeAllScope?: string;
  seeAllRowId?: string;
  brandId?: string;
  subHubId?: string;
}

export interface ParsedRoute {
  page: RoutePage;
  pathname: string;
  params: RouteParams;
  query: Record<string, string>;
  search: string;
}

interface RouterContextType {
  route: ParsedRoute;
  pathname: string;
  query: Record<string, string>;
  navigate: (to: string, options?: { replace?: boolean; state?: any }) => void;
  goBack: (fallback?: string) => void;
}

const RouterContext = createContext<RouterContextType | null>(null);

const ROOT_GROUP_SLUGS = new Set([
  'streaming',
  'trending',
  'new-and-latest',
  'studios',
  'networks',
  'genres',
  'anime',
  'anime-franchises',
  'world',
  'themes',
  'awards',
  'canon-and-best-of',
  'directors',
  'actors',
  'film-collections',
  'tv-collections',
  'decades',
  'runtime',
  'kids'
]);

/**
 * Parse a URL pathname and search query string into a structured ParsedRoute object.
 */
export function parseRoute(pathname: string, search: string = ''): ParsedRoute {
  let pathOnly = pathname;
  let effectiveSearch = search;

  if (pathname.includes('?')) {
    const parts = pathname.split('?');
    pathOnly = parts[0];
    if (!effectiveSearch && parts[1]) {
      effectiveSearch = `?${parts[1]}`;
    }
  }

  const cleanPath = pathOnly.length > 1 && pathOnly.endsWith('/') ? pathOnly.slice(0, -1) : pathOnly || '/';
  const queryParams = new URLSearchParams(effectiveSearch);
  const query: Record<string, string> = {};
  queryParams.forEach((value, key) => {
    query[key] = value;
  });

  const segments = cleanPath.split('/').filter(Boolean);

  // 1. Home or Recommendations
  if (segments.length === 0 || segments[0] === 'home') {
    return {
      page: 'home',
      pathname: '/',
      params: {},
      query,
      search
    };
  }

  const first = segments[0].toLowerCase();

  if (first === 'recommendations' || first === 'for-you') {
    return {
      page: 'recommendations',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 2. Title Details Screen: /details/:mediaType/:id or /title/:mediaType/:id
  if (first === 'details' || first === 'title') {
    let mediaType: 'movie' | 'tv' = 'movie';
    let id: string = '';
    let season: number | undefined;

    if (segments.length >= 3) {
      mediaType = segments[1] === 'tv' || segments[1] === 'series' || segments[1] === 'anime' ? 'tv' : 'movie';
      id = decodeURIComponent(segments[2]);
      if (segments.length >= 5 && segments[3] === 'season') {
        season = parseInt(segments[4], 10) || undefined;
      }
    } else if (segments.length === 2) {
      id = decodeURIComponent(segments[1]);
      mediaType = id.includes('tv') || id.includes('series') ? 'tv' : 'movie';
    }

    return {
      page: 'details',
      pathname: cleanPath,
      params: { mediaType, id, season },
      query,
      search
    };
  }

  // 3. Player Screen: /player/:mediaType/:id or /watch/:mediaType/:id
  if (first === 'player' || first === 'stream' || first === 'watch') {
    let mediaType: 'movie' | 'tv' = 'movie';
    let id: string = '';
    let season: number = 1;
    let episode: number = 1;

    if (segments.length >= 3) {
      mediaType = segments[1] === 'tv' || segments[1] === 'series' || segments[1] === 'anime' ? 'tv' : 'movie';
      id = decodeURIComponent(segments[2]);

      if (segments.length >= 6 && segments[3] === 'season' && segments[5] === 'episode') {
        season = parseInt(segments[4], 10) || 1;
        episode = parseInt(segments[6], 10) || 1;
      } else if (segments.length >= 5) {
        season = parseInt(segments[3], 10) || 1;
        episode = parseInt(segments[4], 10) || 1;
      }
    } else if (segments.length === 2) {
      id = decodeURIComponent(segments[1]);
      mediaType = id.includes('tv') || id.includes('series') ? 'tv' : 'movie';
    }

    return {
      page: 'player',
      pathname: cleanPath,
      params: { mediaType, id, season, episode },
      query,
      search
    };
  }

  // 3b. Source Selection Screen: /sources/:mediaType/:id
  if (first === 'sources') {
    let mediaType: 'movie' | 'tv' = 'movie';
    let id: string = '';
    let season: number = 1;
    let episode: number = 1;

    if (segments.length >= 3) {
      mediaType = segments[1] === 'tv' || segments[1] === 'series' || segments[1] === 'anime' ? 'tv' : 'movie';
      id = decodeURIComponent(segments[2]);

      if (segments.length >= 6 && segments[3] === 'season' && segments[5] === 'episode') {
        season = parseInt(segments[4], 10) || 1;
        episode = parseInt(segments[6], 10) || 1;
      } else if (segments.length >= 5) {
        season = parseInt(segments[3], 10) || 1;
        episode = parseInt(segments[4], 10) || 1;
      }
    } else if (segments.length === 2) {
      id = decodeURIComponent(segments[1]);
      mediaType = id.includes('tv') || id.includes('series') ? 'tv' : 'movie';
    }

    return {
      page: 'sources',
      pathname: cleanPath,
      params: { mediaType, id, season, episode },
      query,
      search
    };
  }

  // 4. See All Catalog Page: /see-all/xperience/:type/:catalogId or /see-all/:scope/:rowId
  if (first === 'see-all') {
    if (segments[1]?.toLowerCase() === 'asian-hub' && segments.length >= 4) {
      const catalogType: 'movie' | 'series' =
        segments[2]?.toLowerCase() === 'series' || segments[2]?.toLowerCase() === 'tv'
          ? 'series'
          : 'movie';
      const catalogId = decodeURIComponent(segments[3]);
      return {
        page: 'see-all',
        pathname: cleanPath,
        params: {
          seeAllScope: 'asian-hub',
          catalogType,
          catalogId,
          seeAllRowId: catalogId
        },
        query,
        search
      };
    }

    if (segments[1]?.toLowerCase() === 'xperience' && segments.length >= 4) {
      const catalogType: 'movie' | 'series' =
        segments[2]?.toLowerCase() === 'series' || segments[2]?.toLowerCase() === 'tv'
          ? 'series'
          : 'movie';
      const catalogId = decodeURIComponent(segments[3]);
      return {
        page: 'see-all',
        pathname: cleanPath,
        params: {
          seeAllScope: 'xperience',
          catalogType,
          catalogId,
          seeAllRowId: catalogId
        },
        query,
        search
      };
    }

    return {
      page: 'see-all',
      pathname: cleanPath,
      params: {
        seeAllScope: segments[1] ? decodeURIComponent(segments[1]) : 'collection',
        seeAllRowId: segments[2] ? decodeURIComponent(segments[2]) : ''
      },
      query,
      search
    };
  }

  // 5. Xperience Root Groups & Folders: /groups, /group/:groupId, /group/:groupId/folder/:folderId
  if (first === 'groups') {
    return {
      page: 'groups',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  if (first === 'group' && segments[1]) {
    const groupId = decodeURIComponent(segments[1]);
    if (segments[2]?.toLowerCase() === 'folder' && segments[3]) {
      return {
        page: 'folder',
        pathname: cleanPath,
        params: {
          groupId,
          folderId: decodeURIComponent(segments[3])
        },
        query,
        search
      };
    }
    return {
      page: 'group',
      pathname: cleanPath,
      params: { groupId },
      query,
      search
    };
  }

  // Direct root group slug routes (/streaming, /genres, /studios, /anime, etc.)
  if (ROOT_GROUP_SLUGS.has(first) || first === 'genre' || first === 'ott' || first === 'ott-hub' || first === 'platforms') {
    const mappedGroup =
      first === 'genre'
        ? 'genres'
        : first === 'ott' || first === 'ott-hub' || first === 'platforms'
          ? 'streaming'
          : first;

    if (segments[1]) {
      return {
        page: 'folder',
        pathname: cleanPath,
        params: {
          groupId: mappedGroup,
          folderId: decodeURIComponent(segments[1])
        },
        query,
        search
      };
    }

    return {
      page: 'group',
      pathname: cleanPath,
      params: { groupId: mappedGroup },
      query,
      search
    };
  }

  // 6. Event Hub (Unified into Home Event Hub)
  if (first === 'event-hub' || first === 'events') {
    return {
      page: 'home',
      pathname: '/',
      params: {},
      query: { ...query, focusEventHub: '1' },
      search
    };
  }

  // 6b. BUZZ (Entertainment Culture Hub) & Announcements / News
  if (first === 'buzz' || first === 'announcements' || first === 'news') {
    return {
      page: 'announcements',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 7. Stremio Discover Page (/discover)
  if (first === 'discover') {
    return {
      page: 'discover',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 7a. Xperience Catalogs Directory (/catalogs, /xperience/catalogs, /xperience)
  if (
    (first === 'xperience' && (!segments[1] || segments[1].toLowerCase() === 'catalogs')) ||
    first === 'catalogs'
  ) {
    if (query.catalog) {
      const catalogType: 'movie' | 'series' = query.type === 'series' ? 'series' : 'movie';
      return {
        page: 'see-all',
        pathname: cleanPath,
        params: {
          seeAllScope: 'xperience',
          catalogType,
          catalogId: query.catalog,
          seeAllRowId: query.catalog
        },
        query,
        search
      };
    }
    if (query.group && ROOT_GROUP_SLUGS.has(query.group.toLowerCase())) {
      return {
        page: 'group',
        pathname: cleanPath,
        params: { groupId: query.group.toLowerCase() },
        query,
        search
      };
    }
    return {
      page: 'xperience-catalogs',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 7b. My List / Watchlist (/watchlist, /my-list)
  if (first === 'watchlist' || first === 'my-list') {
    return {
      page: 'watchlist',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 7b1. Episode Calendar & Airing Schedule (/schedule, /calendar)
  if (first === 'schedule' || first === 'calendar') {
    return {
      page: 'schedule',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 7b2. Continue Watching & Catch Up (/continue-watching, /catch-up, /catchup)
  if (first === 'continue-watching' || first === 'catch-up' || first === 'catchup') {
    return {
      page: 'continue-watching',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 7c. Watch History (/history, /watch-history)
  if (first === 'history' || first === 'watch-history') {
    return {
      page: 'history',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 7d. Search (/search, /find)
  if (first === 'search' || first === 'find') {
    return {
      page: 'search',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 7e. Roulette (/roulette)
  if (first === 'roulette') {
    return {
      page: 'roulette',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 7f. Country-Separated Asian Hub (/asian-hub, /asian-hub/:country)
  if (first === 'asian-hub' || first === 'asian') {
    return {
      page: 'asian-hub',
      pathname: cleanPath,
      params: {
        subHubId: segments[1] ? decodeURIComponent(segments[1]) : query.country || undefined
      },
      query,
      search
    };
  }

  // 8. Xperience Collection: /collections, /collection/:id, /xperience/collections, /lists, /hub
  if (
    first === 'collections' ||
    first === 'collection' ||
    first === 'lists' ||
    first === 'hub' ||
    (first === 'xperience' && (segments[1]?.toLowerCase() === 'collections' || segments[1]?.toLowerCase() === 'collection'))
  ) {
    const collectionId =
      first === 'xperience' && segments[2]
        ? decodeURIComponent(segments[2])
        : segments[1] && first !== 'lists'
          ? decodeURIComponent(segments[1])
          : query.id || undefined;
    return {
      page: 'xperience-collection',
      pathname: cleanPath,
      params: { collectionId },
      query,
      search
    };
  }

  // 9. Nuvio Connections & Sync Screen: /connections
  if (first === 'connections' || first === 'nuvio') {
    return {
      page: 'connections',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 10. Addons & Stream Sources: /addons
  if (first === 'addons') {
    return {
      page: 'addons',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // 11. Settings: /settings
  if (first === 'settings') {
    return {
      page: 'settings',
      pathname: cleanPath,
      params: {},
      query,
      search
    };
  }

  // Default fallback to Home
  return {
    page: 'home',
    pathname: '/',
    params: {},
    query,
    search
  };
}

export const RouterProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname || '/');
  const [currentSearch, setCurrentSearch] = useState<string>(() => window.location.search || '');

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname || '/');
      setCurrentSearch(window.location.search || '');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const route = useMemo(() => {
    return parseRoute(currentPath, currentSearch);
  }, [currentPath, currentSearch]);

  const query = route.query;

  const navigate = useCallback((to: string, options?: { replace?: boolean; state?: any }) => {
    try {
      const url = new URL(to, window.location.origin);
      const targetPath = url.pathname;
      const targetSearch = url.search;

      if (options?.replace) {
        window.history.replaceState(options?.state || {}, '', to);
      } else {
        window.history.pushState(options?.state || {}, '', to);
      }

      setCurrentPath(targetPath);
      setCurrentSearch(targetSearch);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    } catch {
      if (options?.replace) {
        window.history.replaceState(options?.state || {}, '', to);
      } else {
        window.history.pushState(options?.state || {}, '', to);
      }
      const [path, search] = to.split('?');
      setCurrentPath(path || '/');
      setCurrentSearch(search ? `?${search}` : '');
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);

  const goBack = useCallback((fallback: string = '/') => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      navigate(fallback);
    }
  }, [navigate]);

  const value = useMemo(() => ({
    route,
    pathname: currentPath,
    query,
    navigate,
    goBack
  }), [route, currentPath, query, navigate, goBack]);

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
};

export function useRouter() {
  const ctx = useContext(RouterContext);
  if (!ctx) {
    throw new Error('useRouter must be used within a RouterProvider');
  }
  return ctx;
}

export interface LinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
  replace?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const Link: React.FC<LinkProps> = ({ to, replace, className = '', children, onClick, ...rest }) => {
  const { navigate } = useRouter();

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onClick) onClick(e);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    navigate(to, { replace });
  };

  return (
    <a
      href={to}
      onClick={handleClick}
      className={className}
      {...rest}
    >
      {children}
    </a>
  );
};
