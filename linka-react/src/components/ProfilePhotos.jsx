import { useState } from 'react';
import { useStyles } from '../hooks/useStyles';
import photosCss from '../styles/photos.css?inline';
import { albumsOf } from '../services/photos';

const PAGE = 60;
const ALT = { avatar: 'Profile picture', cover: 'Cover photo', post: 'Photo from a post' };

/**
 * The Photos tab: "All photos" and "Albums" (Profile pictures, Cover photos, Post photos), like Facebook.
 * Opening a photo is up to the parent (it owns the viewer): onOpen(scope, index) where scope is
 * 'all' or an album key.
 */
export default function ProfilePhotos({ items, historyOk, mine, firstName, onOpen, onAdd }) {
  useStyles([photosCss]);
  const [view, setView] = useState('all'); // all | albums
  const [album, setAlbum] = useState(null); // album key while one is open
  const [shown, setShown] = useState(PAGE);

  const albums = albumsOf(items);
  const open = album ? albums.find((a) => a.key === album) : null;
  const list = open ? open.items : items;
  const scope = open ? open.key : 'all';

  const pick = (v) => { setView(v); setAlbum(null); setShown(PAGE); };

  return (
    <section className="profile-card pg" aria-label="Photos">
      <div className="pg-head">
        <h2>Photos</h2>
        <div className="pg-tools">
          <div className="pg-seg" role="group" aria-label="Show">
            <button type="button" aria-pressed={view === 'all'} onClick={() => pick('all')}>All photos</button>
            <button type="button" aria-pressed={view === 'albums'} onClick={() => pick('albums')}>Albums</button>
          </div>
          {mine && <button type="button" className="pg-add" onClick={onAdd}>+ Add photos</button>}
        </div>
      </div>

      {mine && !historyOk && (
        <p className="pg-note" role="note">
          Your earlier profile pictures and cover photos are not being kept yet. Run <strong>supabase/photos.sql</strong> in
          Supabase to turn that on.
        </p>
      )}

      {!items.length && (
        <div className="pg-empty">
          <strong>No photos yet</strong>
          <p>{mine ? 'Photos you post and your profile pictures will show up here.' : `${firstName} has not shared any photos you can see yet.`}</p>
          {mine && <button type="button" className="pg-add" onClick={onAdd}>Add photos</button>}
        </div>
      )}

      {items.length > 0 && view === 'albums' && !open && (
        <div className="pg-albums">
          {albums.map((a) => {
            const cover = a.items.find((x) => x.current) || a.items[0];
            return (
              <button type="button" className="pg-album" key={a.key} onClick={() => { setAlbum(a.key); setShown(PAGE); }}>
                <span className="pg-album-cover"><img src={cover.url} alt="" loading="lazy" /></span>
                <strong>{a.title}</strong>
                <small>{a.items.length === 1 ? '1 photo' : `${a.items.length} photos`}</small>
              </button>
            );
          })}
        </div>
      )}

      {items.length > 0 && (view === 'all' || open) && (
        <>
          {open && (
            <>
              <button type="button" className="pg-back" onClick={() => setAlbum(null)}>‹ Albums</button>
              <p className="pg-sub"><strong>{open.title}</strong> · {open.items.length === 1 ? '1 photo' : `${open.items.length} photos`}</p>
            </>
          )}
          <div className="pg-grid">
            {list.slice(0, shown).map((it, i) => (
              <button type="button" className="pg-cell" key={it.id} aria-label={`Open ${ALT[it.kind].toLowerCase()} ${i + 1} of ${list.length}`} onClick={() => onOpen(scope, i)}>
                <img src={it.url} alt="" loading="lazy" />
              </button>
            ))}
          </div>
          {list.length > shown && <button type="button" className="pg-more" onClick={() => setShown((n) => n + PAGE)}>Show more</button>}
        </>
      )}
    </section>
  );
}
