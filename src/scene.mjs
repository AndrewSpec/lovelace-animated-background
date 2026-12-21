function list(value) {
  return Array.isArray(value) ? value : [];
}

const CDN_VIDEO = /^https?:\/\/cdn\.flixel\.com\/flixel\/([a-z0-9]{20})\.hd\.mp4$/;

function localVideoUrl(url, localVideos) {
  if (typeof url !== 'string' || typeof localVideos?.has !== 'function') return url;
  const match = CDN_VIDEO.exec(url);
  if (!match || !localVideos.has(match[1])) return url;
  return `/local/animated-background/${match[1]}.hd.mp4`;
}

const PROFILE_EXCLUDED = new Set([
  'default_url', 'state_url', 'views', 'groups', 'device_profiles',
  'included_users', 'excluded_users', 'included_devices', 'excluded_devices',
]);

const PROFILE_MANAGED = [
  'enabled', 'renderer', 'entity', 'opacity', 'transparent_panel', 'refresh_on_update', 'background',
  'refresh_interval', 'video_cache', 'quality', 'scenery', 'animations', 'parallax',
  'rain_intensity', 'snow_intensity', 'hail_intensity', 'max_fps',
  'aurora', 'meteors', 'rainbow', 'halo', 'birds', 'puddles', 'window_drops', 'mist', 'season',
  'wind_effects', 'snow_cover', 'heat_shimmer',
];

function browserEntityIds(value) {
  const entities = new Set();
  function add(item) {
    if (typeof item === 'string') {
      if (item.trim()) entities.add(item.trim().toLowerCase());
      return;
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    if (typeof item.entity_id === 'string' && item.entity_id.trim()) {
      entities.add(item.entity_id.trim().toLowerCase());
    }
  }
  if (Array.isArray(value) || value instanceof Set) {
    for (const item of value) add(item);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) add(item);
  }
  return entities;
}

function groupMembers(entityId, hass, seen = new Set()) {
  const key = entityId.toLowerCase();
  if (seen.has(key)) return [];
  seen.add(key);
  const members = hass?.states?.[key]?.attributes?.entity_id;
  const ids = Array.isArray(members)
    ? members
    : typeof members === 'string' ? members.split(',') : [];
  const found = [];
  for (const member of ids) {
    if (typeof member !== 'string' || !member.trim()) continue;
    const id = member.trim().toLowerCase();
    found.push(id, ...groupMembers(id, hass, seen));
  }
  return found;
}

function profileScore(profile, agent, entities, hass) {
  let best = null;
  const device = typeof profile.device === 'string' ? profile.device.trim().toLowerCase() : '';
  if (device) {
    if (entities.has(device)) best = { tier: 2, weight: 1 };
    else if (groupMembers(device, hass).some(id => entities.has(id))) best = { tier: 1, weight: 1 };
  }
  const match = typeof profile.match === 'string' ? profile.match.trim().toLowerCase() : '';
  if (match && agent.includes(match)) {
    const candidate = { tier: 0, weight: match.length };
    if (!best || candidate.tier > best.tier || (candidate.tier === best.tier && candidate.weight > best.weight)) {
      best = candidate;
    }
  }
  return best;
}

function matchingProfile(profiles, agent, entities, hass) {
  let best = null;
  let bestTier = -1;
  let bestWeight = -1;
  for (const profile of list(profiles)) {
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) continue;
    if (typeof profile.name !== 'string' || !profile.name.trim()) continue;
    if (!profile.settings || typeof profile.settings !== 'object' || Array.isArray(profile.settings)) continue;
    const score = profileScore(profile, agent, entities, hass);
    if (!score) continue;
    if (score.tier > bestTier || (score.tier === bestTier && score.weight > bestWeight)) {
      best = profile;
      bestTier = score.tier;
      bestWeight = score.weight;
    }
  }
  return best;
}

function applyProfile(base, profile) {
  if (!profile) return base;
  const config = { ...base };
  // A profile is a complete device-specific snapshot: managed keys missing
  // from it fall back to the application defaults, not to Default settings.
  for (const key of PROFILE_MANAGED) delete config[key];
  for (const [key, value] of Object.entries(profile.settings)) {
    if (PROFILE_EXCLUDED.has(key)) continue;
    config[key] = value;
  }
  return config;
}

function activeView(lovelace, pathname) {
  const views = list(lovelace.config.views);
  const route = String(pathname.split('/').filter(Boolean)[1] ?? lovelace.current_view ?? 0);
  const named = views.findIndex(view => view?.path != null && String(view.path) === route);
  const index = named >= 0 ? named : /^\d+$/.test(route) ? Number(route) : null;
  const view = views[index];
  return { path: String(view?.path ?? route), index, group: view?.animated_background };
}

function effectiveConfig(root, { path, index, group }, profile) {
  if (group === 'none') return null;
  const { groups, views, device_profiles, ...options } = root;
  const base = applyProfile(options, profile);
  const named = group && list(groups).find(item => item?.name === group);
  const byPath = key => list(views).find(item => item?.path != null && String(item.path) === key);
  const local = named?.config ?? byPath(path)?.config ?? (index == null ? null : byPath(String(index))?.config);
  if (local == null) return base;
  if (typeof local !== 'object' || Array.isArray(local)) return null;
  // View and group sources are independent of the dashboard's state mapping.
  const { entity, state_url, default_url, ...presentation } = base;
  const config = { ...presentation, ...local };
  if (local.video_cache && typeof local.video_cache === 'object' && !Array.isArray(local.video_cache)) {
    config.video_cache = { ...presentation.video_cache, ...local.video_cache };
  }
  // A local allowlist or blocklist replaces the policy for that audience only.
  for (const audience of ['users', 'devices']) {
    const include = `included_${audience}`;
    const exclude = `excluded_${audience}`;
    if (include in local || exclude in local) {
      config[include] = local[include];
      config[exclude] = local[exclude];
    }
  }
  return config;
}

function allowed(included, excluded, matches) {
  const match = item => typeof item === 'string' && item.length > 0 && matches(item.toLowerCase());
  return (!Array.isArray(included) || included.some(match)) && !list(excluded).some(match);
}

function dailyChoice(urls, state, now) {
  if (!Array.isArray(urls)) return urls;
  if (!urls.length) return null;
  const seed = `${state || 'default'}|${now.toISOString().slice(0, 10)}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (31 * hash + seed.charCodeAt(i)) >>> 0;
  return urls[hash % urls.length];
}

export function resolveScene({ lovelace, hass, pathname = '', userAgent = '', now = new Date(), localVideos = null, browserEntities = null }) {
  const root = lovelace?.config?.animated_background;
  if (!root) return null;
  const agent = String(userAgent).toLowerCase();
  const entities = browserEntityIds(browserEntities);
  const profile = matchingProfile(root.device_profiles, agent, entities, hass);
  if (root.enabled === false && !profile) return null;
  const config = effectiveConfig(root, activeView(lovelace, pathname), profile);
  if (!config || config.enabled === false) return null;

  const user = String(hass?.user?.name ?? '').toLowerCase();
  if (!allowed(config.included_users, config.excluded_users, name => name === user) ||
      !allowed(config.included_devices, config.excluded_devices, device => agent.includes(device))) return null;

  const entity = hass?.states?.[config.entity];
  const stamp = entity?.last_updated;
  if (typeof config.renderer === 'string') config.renderer = config.renderer.toLowerCase();
  if (config.renderer === 'cielo') {
    if (!entity || !/^weather\..+/.test(config.entity)) return null;
    return { kind: 'cielo', url: null, config, stamp };
  }

  const state = entity?.state;
  const mapped = state && Object.hasOwn(config.state_url ?? {}, state) ? config.state_url[state] : null;
  const chosen = dailyChoice(mapped, state, now) ?? dailyChoice(config.default_url, 'default', now);
  if (typeof chosen !== 'string' || !chosen.trim() || chosen === 'none') return null;
  const url = localVideoUrl(chosen, localVideos);
  const kind = /\.(mp4|webm)$/i.test(url.split(/[?#]/, 1)[0]) ? 'video' : 'image';
  return { kind, url, config, stamp };
}
