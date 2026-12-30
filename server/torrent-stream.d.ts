declare module 'torrent-stream' {
  import { Readable } from 'stream';
  import { EventEmitter } from 'events';

  export interface TorrentFile {
    name: string;
    path: string;
    length: number;
    offset: number;
    select(): void;
    deselect(): void;
    createReadStream(opts?: { start?: number; end?: number }): Readable;
  }

  export interface TorrentBitfield {
    get(index: number): boolean;
    set(index: number, value?: boolean): void;
  }

  export interface TorrentEngine extends EventEmitter {
    infoHash: string;
    files: TorrentFile[];
    bitfield?: TorrentBitfield;
    torrent?: {
      name: string;
      length: number;
      pieceLength: number;
      pieces?: string[];
    };
    swarm: {
      wires: any[];
      downloaded: number;
      uploaded: number;
      downloadSpeed(): number;
      uploadSpeed(): number;
    };
    select(from: number, to: number, priority: boolean | number, notify?: () => void): void;
    deselect(from: number, to: number, priority: boolean | number, notify?: () => void): void;
    critical(piece: number, width?: number): void;
    listen(port?: number, cb?: () => void): void;
    destroy(cb?: () => void): void;
    remove(keepPieces?: boolean, cb?: () => void): void;
  }

  export interface TorrentStreamOptions {
    connections?: number;
    uploads?: number;
    timeout?: number;
    tmp?: string;
    path?: string;
    verify?: boolean;
    dht?: boolean | Record<string, any>;
    tracker?: boolean;
    trackers?: string[];
    name?: string;
  }

  export default function torrentStream(
    magnetOrTorrent: string | Buffer,
    options?: TorrentStreamOptions
  ): TorrentEngine;
}
