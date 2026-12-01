import { useState } from 'react';
import { Heart } from 'lucide-react';
import { SiSpotify } from 'react-icons/si';
import { PrefetchLink } from '@/components/PrefetchLink';
import { LogoMark } from '@/components/icons/LogoMark';
import { LoadError } from '@/components/music/States';
import { useSpotifyPlaylists } from '@/data/spotify/queries';
import { useSpotifyAuth } from '@/extension/useSpotifyAuth';
import { HomeSkeleton } from '@/skeletons/PageSkeletons';

const FILTERS = ['All', 'Music', 'Podcasts'] as const;

export function SpotifyHomeView() {
  const playlists = useSpotifyPlaylists();
  const spotifyAuth = useSpotifyAuth();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');

  const user = spotifyAuth.state === 'ready' ? spotifyAuth.auth.user : null;

  if (playlists.isError && !playlists.data) {
    return <LoadError error={playlists.error} onRetry={() => void playlists.refetch()} />;
  }
  if (!playlists.data) return <HomeSkeleton />;

  const items = playlists.data;
  const quickItems = items.slice(0, 8);
  const madeForYou = items.filter((p) => p.id !== 'liked').slice(0, 10);
  const yourPlaylists = items.filter((p) => p.id !== 'liked');

  return (
    <div className="px-(--body-gutter) pt-14 pb-8">
      {/* Top Bar: Resso logo + Home + Filter Chips + Spotify User Avatar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <LogoMark size={30} />
          <h1 className="type-header-emphasized text-primary">Home</h1>
        </div>

        {user && (
          <PrefetchLink
            to="/settings"
            className="flex items-center gap-2.5 rounded-pill bg-quinary py-1 pr-3 pl-1 transition-colors hover:bg-quaternary"
            title={user.name}
          >
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="size-7 rounded-full object-cover"
              />
            ) : (
              <span className="grid size-7 place-items-center rounded-full bg-[#1DB954] type-[700_12px/1] text-black">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="max-w-[140px] truncate type-callout-emphasized text-primary">{user.name}</span>
          </PrefetchLink>
        )}
      </div>

      {/* Filter Pills */}
      <div className="mb-6 flex items-center gap-2">
        {FILTERS.map((chip) => {
          const active = filter === chip;
          return (
            <button
              key={chip}
              type="button"
              onClick={() => setFilter(chip)}
              className={`rounded-pill px-4 py-1.5 type-[600_13px/18px] transition-colors ${
                active ? 'bg-[#1DB954] text-black' : 'bg-[#2A2A2A] text-white hover:bg-[#3A3A3A]'
              }`}
            >
              {chip}
            </button>
          );
        })}
      </div>

      {filter === 'Podcasts' ? (
        <div className="rounded-large bg-shelf p-8 text-center">
          <p className="type-title-2-emphasized text-primary">Spotify Music Focus</p>
          <p className="mt-1 type-body text-secondary">Switch to All or Music to browse your Liked Songs and Spotify playlists.</p>
        </div>
      ) : (
        <>
          {/* 2-Column Quick Access Grid */}
          {quickItems.length > 0 && (
            <div className="mb-8 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              {quickItems.map((p) => {
                const isLiked = p.id === 'liked';
                return (
                  <PrefetchLink
                    key={p.id}
                    to={`/spotify/playlist/${encodeURIComponent(p.id)}`}
                    className="group flex h-14 items-center overflow-hidden rounded-[6px] bg-[#282828]/90 transition-colors hover:bg-[#383838]"
                  >
                    {isLiked ? (
                      <div
                        className="grid size-14 flex-none place-items-center"
                        style={{ background: 'linear-gradient(135deg, #450AF5, #C4EFD9)' }}
                      >
                        <Heart size={22} className="text-white" fill="currentColor" />
                      </div>
                    ) : p.imageUrl ? (
                      <img src={p.imageUrl} alt="" className="size-14 flex-none object-cover" />
                    ) : (
                      <div className="grid size-14 flex-none place-items-center bg-[#333333] text-[#1DB954]">
                        <SiSpotify size={22} />
                      </div>
                    )}
                    <span className="min-w-0 flex-1 truncate px-3 type-[600_13px/16px] text-white">{p.name}</span>
                  </PrefetchLink>
                );
              })}
            </div>
          )}

          {/* Made For You Shelf */}
          {madeForYou.length > 0 && (
            <section className="mb-8">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="type-title-1-emphasized text-primary">Made For You</h2>
                <PrefetchLink to="/spotify" className="type-callout-emphasized text-secondary hover:text-primary">
                  Show all
                </PrefetchLink>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {madeForYou.map((p) => (
                  <PrefetchLink
                    key={p.id}
                    to={`/spotify/playlist/${encodeURIComponent(p.id)}`}
                    className="group rounded-medium bg-shelf p-3 transition-colors hover:bg-quinary"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-medium bg-[#282828]">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt=""
                          className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="grid size-full place-items-center text-[#1DB954]">
                          <SiSpotify size={40} />
                        </div>
                      )}
                      <span className="absolute top-2 left-2 grid size-5 place-items-center rounded-full bg-black/70 text-[#1DB954]">
                        <SiSpotify size={12} />
                      </span>
                    </div>
                    <p className="mt-2.5 truncate type-body-emphasized text-primary">{p.name}</p>
                    <p className="mt-0.5 truncate type-callout text-secondary">
                      {p.owner ? `Playlist • ${p.owner}` : 'Playlist • Spotify'}
                    </p>
                  </PrefetchLink>
                ))}
              </div>
            </section>
          )}

          {/* Your Playlists Grid */}
          {yourPlaylists.length > 0 && (
            <section>
              <h2 className="mb-3 type-title-1-emphasized text-primary">Your Playlists</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {yourPlaylists.map((p) => (
                  <PrefetchLink
                    key={`all-${p.id}`}
                    to={`/spotify/playlist/${encodeURIComponent(p.id)}`}
                    className="group rounded-medium bg-shelf p-3 transition-colors hover:bg-quinary"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-medium bg-[#282828]">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt=""
                          className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="grid size-full place-items-center text-[#1DB954]">
                          <SiSpotify size={40} />
                        </div>
                      )}
                    </div>
                    <p className="mt-2.5 truncate type-body-emphasized text-primary">{p.name}</p>
                    <p className="mt-0.5 truncate type-callout text-secondary">{p.owner ?? 'Spotify'}</p>
                  </PrefetchLink>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
