import { editorialEngine } from './editorial-engine.js';
import { tmdb } from './tmdb.js';

export function registerEditorialRoutes(app: any) {
  app.get('/api/media/editorial', async (req: any, res: any) => {
    try {
      const mediaId = (req.query.mediaId as string) || 'unknown';
      const imdbId = req.query.imdbId as string | undefined;
      const title = (req.query.title as string) || 'Untitled';
      const mediaType = (req.query.mediaType as 'movie' | 'tv') || 'tv';
      const overview = req.query.overview as string | undefined;
      const forceRefreshSection = req.query.forceRefreshSection as any;
      const targetSeasonNumber = req.query.targetSeasonNumber ? parseInt(req.query.targetSeasonNumber, 10) : undefined;
      const targetCharacterName = req.query.targetCharacterName as string | undefined;

      let tmdbId: number | undefined;
      const tmdbMatch = mediaId.match(/^(?:tmdb-(?:movie|tv)-|tmdb:)?(\d+)$/i);
      if (tmdbMatch) {
        tmdbId = parseInt(tmdbMatch[1], 10);
      } else if (/^tt\d+$/i.test(mediaId)) {
        const found = await tmdb.findByImdbId(mediaId);
        if (found?.tmdbId) tmdbId = found.tmdbId;
      } else if (imdbId) {
        const found = await tmdb.findByImdbId(imdbId);
        if (found?.tmdbId) tmdbId = found.tmdbId;
      }

      let details: any = null;
      if (tmdbId) {
        try {
          details = await tmdb.getDetails(mediaType, tmdbId, { skipQuotes: true });
        } catch {}
      }

      const resolvedOverview = overview || details?.overview || '';
      const resolvedSeasons = details?.seasons || [];
      const resolvedCast = details?.cast || [];

      const payload = await editorialEngine.getOrGenerateEditorial({
        mediaId,
        imdbId: imdbId || details?.imdbId,
        title: title !== 'Untitled' ? title : (details?.title || 'Untitled'),
        mediaType,
        year: details?.year,
        genres: details?.genres,
        overview: resolvedOverview,
        seasons: resolvedSeasons,
        cast: resolvedCast,
        forceRefreshSection,
        targetSeasonNumber,
        targetCharacterName
      });

      res.json(payload);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to resolve Pineapple+ editorial data.' });
    }
  });
}
