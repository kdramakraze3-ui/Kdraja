import { tmdb } from './tmdb.js';
import { FranchiseCollectionData } from './franchises-data.js';
import { franchiseResolver } from './franchise-resolver.js';
import { customCollections } from './custom-collections.js';

export interface PageRowData {
  id: string;
  title: string;
  mediaType: 'movie' | 'tv';
  source: string;
  sourceUrl: string;
  updatedAt: string;
  items: any[];
  status: 'PASS' | 'FAIL' | 'hidden';
  reason?: string;
}

export interface PageCategoryData {
  pageId: 'movies' | 'series';
  title: string;
  subtitle: string;
  backdropUrl: string;
  heroItems: any[];
  rows: PageRowData[];
  franchises: FranchiseCollectionData[];
  checkedAt: string;
}

class MovieSeriesPagesService {
  async getMoviesPageData(forceRefresh = false): Promise<PageCategoryData> {
    const [trending, inTheaters, popular, topRated, newReleases, upcoming, netflixCol, disneyCol] = await Promise.all([
      tmdb.getTrending('movie', 'week'),
      tmdb.getNowPlayingInTheaters(),
      tmdb.getPopularMovies(1),
      tmdb.getTopRated('movie', 1),
      tmdb.getLiveNewMovies(1),
      tmdb.getUpcoming(1),
      customCollections.resolveOttCatalogSource('netflix', 'movie', { sub: 'popular', page: 1 }).catch(() => null),
      customCollections.resolveOttCatalogSource('disney+', 'movie', { sub: 'popular', page: 1 }).catch(() => null)
    ]);
    const netflixMovies = netflixCol?.items?.length ? netflixCol.items : await tmdb.getPopularMovies(2);
    const disneyMovies = disneyCol?.items?.length ? disneyCol.items : await tmdb.getPopularMovies(3);

    const heroItems = (inTheaters?.length ? inTheaters : trending).slice(0, 5);

    const rows: PageRowData[] = [
      {
        id: 'in-theaters',
        title: 'In Theaters Now',
        mediaType: 'movie',
        source: 'Cinemeta / TMDB Now Playing',
        sourceUrl: 'https://api.themoviedb.org/3/movie/now_playing',
        updatedAt: new Date().toISOString(),
        items: inTheaters || [],
        status: inTheaters?.length ? 'PASS' : 'FAIL',
        reason: inTheaters?.length ? undefined : 'No items returned from source'
      },
      {
        id: 'trending-week',
        title: 'Trending This Week',
        mediaType: 'movie',
        source: 'Trakt / TMDB Trending',
        sourceUrl: 'https://api.themoviedb.org/3/trending/movie/week',
        updatedAt: new Date().toISOString(),
        items: trending || [],
        status: trending?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'popular-movies',
        title: 'Popular Movies',
        mediaType: 'movie',
        source: 'Cinemeta / TMDB Popular',
        sourceUrl: 'https://api.themoviedb.org/3/movie/popular',
        updatedAt: new Date().toISOString(),
        items: popular || [],
        status: popular?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'top-rated-movies',
        title: 'Top Rated Movies',
        mediaType: 'movie',
        source: 'Cinemeta / TMDB Top Rated',
        sourceUrl: 'https://api.themoviedb.org/3/movie/top_rated',
        updatedAt: new Date().toISOString(),
        items: topRated || [],
        status: topRated?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'new-releases',
        title: 'New Releases (Last 60 Days)',
        mediaType: 'movie',
        source: 'TMDB Discover Movie (Recent)',
        sourceUrl: 'https://api.themoviedb.org/3/discover/movie?sort_by=release_date.desc',
        updatedAt: new Date().toISOString(),
        items: newReleases || [],
        status: newReleases?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'coming-soon',
        title: 'Coming Soon',
        mediaType: 'movie',
        source: 'TMDB Upcoming',
        sourceUrl: 'https://api.themoviedb.org/3/movie/upcoming',
        updatedAt: new Date().toISOString(),
        items: upcoming || [],
        status: upcoming?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'platform-netflix',
        title: 'Netflix Movies',
        mediaType: 'movie',
        source: netflixCol ? 'Custom Collection · Netflix' : 'TMDB Popular',
        sourceUrl: 'collection://collection-ERFS5GWK/netflix/movie',
        updatedAt: new Date().toISOString(),
        items: netflixMovies || [],
        status: netflixMovies?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'platform-disney',
        title: 'Disney+ Movies',
        mediaType: 'movie',
        source: disneyCol ? 'Custom Collection · Disney+' : 'TMDB Popular',
        sourceUrl: 'collection://collection-ERFS5GWK/disney-plus/movie',
        updatedAt: new Date().toISOString(),
        items: disneyMovies || [],
        status: disneyMovies?.length ? 'PASS' : 'FAIL'
      }
    ];

    const movieFranchises = await franchiseResolver.getCardSummaries('movie');

    return {
      pageId: 'movies',
      title: 'Movies Catalog',
      subtitle: 'Curated feature films, cinematic blockbusters, and new releases',
      backdropUrl: 'https://image.tmdb.org/t/p/w1280/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg',
      heroItems,
      rows,
      franchises: movieFranchises,
      checkedAt: new Date().toISOString()
    };
  }

  async getSeriesPageData(forceRefresh = false): Promise<PageCategoryData> {
    const [trending, airing, popular, topRated, newSeries, netflixTvCol, disneyTvCol] = await Promise.all([
      tmdb.getTrending('tv', 'week'),
      tmdb.getLiveTop10Series(),
      tmdb.getPopularSeries(1),
      tmdb.getTopRated('tv', 1),
      tmdb.getLiveNewSeries(1),
      customCollections.resolveOttCatalogSource('netflix', 'tv', { sub: 'popular', page: 1 }).catch(() => null),
      customCollections.resolveOttCatalogSource('disney+', 'tv', { sub: 'popular', page: 1 }).catch(() => null)
    ]);
    const netflixTv = netflixTvCol?.items?.length ? netflixTvCol.items : await tmdb.getPopularSeries(2);
    const disneyTv = disneyTvCol?.items?.length ? disneyTvCol.items : await tmdb.getPopularSeries(3);

    const heroItems = (airing?.length ? airing : trending).slice(0, 5);

    const rows: PageRowData[] = [
      {
        id: 'airing-now',
        title: 'Airing Now',
        mediaType: 'tv',
        source: 'TVmaze / Cinemeta Airing Signal',
        sourceUrl: 'https://api.tvmaze.com/schedule/web',
        updatedAt: new Date().toISOString(),
        items: airing || [],
        status: airing?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'trending-week-tv',
        title: 'Trending This Week',
        mediaType: 'tv',
        source: 'Trakt / TMDB Trending TV',
        sourceUrl: 'https://api.themoviedb.org/3/trending/tv/week',
        updatedAt: new Date().toISOString(),
        items: trending || [],
        status: trending?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'popular-series',
        title: 'Popular Series',
        mediaType: 'tv',
        source: 'Cinemeta / TMDB Popular TV',
        sourceUrl: 'https://api.themoviedb.org/3/tv/popular',
        updatedAt: new Date().toISOString(),
        items: popular || [],
        status: popular?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'top-rated-series',
        title: 'Top Rated Series',
        mediaType: 'tv',
        source: 'Cinemeta / TMDB Top Rated TV',
        sourceUrl: 'https://api.themoviedb.org/3/tv/top_rated',
        updatedAt: new Date().toISOString(),
        items: topRated || [],
        status: topRated?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'new-series',
        title: 'New Series Premieres',
        mediaType: 'tv',
        source: 'TMDB Discover TV',
        sourceUrl: 'https://api.themoviedb.org/3/discover/tv?sort_by=first_air_date.desc',
        updatedAt: new Date().toISOString(),
        items: newSeries || [],
        status: newSeries?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'platform-netflix-tv',
        title: 'Netflix Series',
        mediaType: 'tv',
        source: netflixTvCol ? 'Custom Collection · Netflix' : 'TMDB Popular',
        sourceUrl: 'collection://collection-ERFS5GWK/netflix/tv',
        updatedAt: new Date().toISOString(),
        items: netflixTv || [],
        status: netflixTv?.length ? 'PASS' : 'FAIL'
      },
      {
        id: 'platform-disney-tv',
        title: 'Disney+ Series',
        mediaType: 'tv',
        source: disneyTvCol ? 'Custom Collection · Disney+' : 'TMDB Popular',
        sourceUrl: 'collection://collection-ERFS5GWK/disney-plus/tv',
        updatedAt: new Date().toISOString(),
        items: disneyTv || [],
        status: disneyTv?.length ? 'PASS' : 'FAIL'
      }
    ];

    const tvFranchises = await franchiseResolver.getCardSummaries('tv');

    return {
      pageId: 'series',
      title: 'TV Series Catalog',
      subtitle: 'Prestige television dramas, ongoing broadcasts, and interconnected TV universes',
      backdropUrl: 'https://image.tmdb.org/t/p/w1280/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg',
      heroItems,
      rows,
      franchises: tvFranchises,
      checkedAt: new Date().toISOString()
    };
  }

  async getMovieRowPage(rowId: string, page: number): Promise<any[]> {
    switch (rowId) {
      case 'in-theaters':
        return await tmdb.getNowPlayingInTheaters(page);
      case 'trending-week':
        return await tmdb.getTrending('movie', 'week', page);
      case 'popular-movies':
        return await tmdb.getPopularMovies(page);
      case 'top-rated-movies':
        return await tmdb.getTopRated('movie', page);
      case 'new-releases':
        return await tmdb.getLiveNewMovies(page);
      case 'coming-soon':
        return await tmdb.getUpcoming(page);
      case 'platform-netflix': {
        const res = await customCollections.resolveOttCatalogSource('netflix', 'movie', { sub: 'popular', page }).catch(() => null);
        return res?.items?.length ? res.items : await tmdb.getPopularMovies(page);
      }
      case 'platform-disney': {
        const res = await customCollections.resolveOttCatalogSource('disney+', 'movie', { sub: 'popular', page }).catch(() => null);
        return res?.items?.length ? res.items : await tmdb.getTopRated('movie', page);
      }
      default:
        return await tmdb.getPopularMovies(page);
    }
  }

  async getSeriesRowPage(rowId: string, page: number): Promise<any[]> {
    switch (rowId) {
      case 'airing-now':
        return await tmdb.getRecentSeries(page);
      case 'trending-week-tv':
        return await tmdb.getTrending('tv', 'week', page);
      case 'popular-series':
        return await tmdb.getPopularSeries(page);
      case 'top-rated-series':
        return await tmdb.getTopRated('tv', page);
      case 'new-series':
        return await tmdb.getLiveNewSeries(page);
      case 'platform-netflix-tv': {
        const res = await customCollections.resolveOttCatalogSource('netflix', 'tv', { sub: 'popular', page }).catch(() => null);
        return res?.items?.length ? res.items : await tmdb.getPopularSeries(page);
      }
      case 'platform-disney-tv': {
        const res = await customCollections.resolveOttCatalogSource('disney+', 'tv', { sub: 'popular', page }).catch(() => null);
        return res?.items?.length ? res.items : await tmdb.getTopRated('tv', page);
      }
      default:
        return await tmdb.getPopularSeries(page);
    }
  }
}

export const movieSeriesPagesService = new MovieSeriesPagesService();
