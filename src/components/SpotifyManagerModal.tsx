/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { UserIdentity, TrackMetadata } from '../lib/session-state.js';
import {
  Music2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Laptop,
  Smartphone,
  ExternalLink,
  LogOut,
  Copy,
  Check,
  Play,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { generateRandomString, generateCodeChallenge } from '../lib/pkce.js';
import { LiquidGlassSheet } from './ui/LiquidGlassSheet.js';
import { apiJson } from '../lib/api-client.js';

interface SpotifyManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  myIdentity: UserIdentity;
  onSelectTrack: (track: TrackMetadata) => void;
  onSwitchToTestSource: () => void;
}

export const SpotifyManagerModal: React.FC<SpotifyManagerModalProps> = ({
  isOpen,
  onClose,
  myIdentity,
  onSelectTrack,
  onSwitchToTestSource,
}) => {
  const [spotifyStatus, setSpotifyStatus] = useState<any>(null);
  const [devices, setDevices] = useState<any[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [copiedRedirect, setCopiedRedirect] = useState(false);

  const redirectUri =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/spotify/callback` : '';

  const fetchStatus = async () => {
    try {
      const { ok, data } = await apiJson('/api/spotify/status');
      if (ok) setSpotifyStatus(data);
    } catch {}
  };

  const fetchDevices = async () => {
    setLoadingDevices(true);
    setErrorMsg(null);
    try {
      const { ok, data } = await apiJson('/api/spotify/devices');
      if (ok) {
        setDevices(data.devices || []);
      } else if (spotifyStatus?.users?.[myIdentity]?.connected) {
        setErrorMsg(data.error || 'Could not fetch Spotify devices');
      }
    } catch {
    } finally {
      setLoadingDevices(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void fetchStatus();
      void fetchDevices();
    }
  }, [isOpen, myIdentity]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;

      if (event.data?.type === 'SPOTIFY_AUTH_CALLBACK') {
        const { code, state, error } = event.data;
        if (error) {
          setErrorMsg(`Spotify authorization cancelled: ${error}`);
          setIsConnecting(false);
          return;
        }

        if (code && state) {
          setIsConnecting(true);
          setErrorMsg(null);
          try {
            const { ok, data } = await apiJson('/api/spotify/callback', {
              method: 'POST',
              body: JSON.stringify({ code, state, redirectUri }),
            });
            if (ok && data.success) {
              setSuccessNotice(`Spotify connected as ${data.displayName || myIdentity}!`);
              await fetchStatus();
              await fetchDevices();
            } else {
              setErrorMsg(data.error || 'Failed exchanging Spotify authorization');
            }
          } catch {
            setErrorMsg('Error connecting to Spotify');
          } finally {
            setIsConnecting(false);
          }
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [myIdentity, redirectUri]);

  if (!isOpen) return null;

  const myUserData = spotifyStatus?.users?.[myIdentity];
  const partnerIdentity: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerUserData = spotifyStatus?.users?.[partnerIdentity];
  const isConnected = Boolean(myUserData?.connected);
  const isConfigured = Boolean(spotifyStatus?.configured && spotifyStatus?.clientId);

  const handleCopyRedirect = () => {
    navigator.clipboard.writeText(redirectUri).then(() => {
      setCopiedRedirect(true);
      setTimeout(() => setCopiedRedirect(false), 2000);
    });
  };

  const handleStartOAuth = async () => {
    if (!isConfigured) {
      setErrorMsg(
        'Spotify is not configured on this server yet. Set SPOTIFY_CLIENT_ID in the server environment.'
      );
      return;
    }

    setIsConnecting(true);
    setErrorMsg(null);
    setSuccessNotice(null);

    try {
      const verifier = generateRandomString(64);
      const challenge = await generateCodeChallenge(verifier);
      const state = generateRandomString(32);

      const { ok, data } = await apiJson('/api/spotify/pkce/register', {
        method: 'POST',
        body: JSON.stringify({ state, verifier }),
      });
      if (!ok) {
        setErrorMsg(data.error || 'Could not initialize Spotify PKCE flow');
        setIsConnecting(false);
        return;
      }

      const scopes = [
        'user-read-playback-state',
        'user-modify-playback-state',
        'user-read-currently-playing',
      ].join(' ');

      const authUrl = `https://accounts.spotify.com/authorize?client_id=${encodeURIComponent(
        spotifyStatus.clientId
      )}&response_type=code&redirect_uri=${encodeURIComponent(
        redirectUri
      )}&scope=${encodeURIComponent(scopes)}&code_challenge_method=S256&code_challenge=${encodeURIComponent(
        challenge
      )}&state=${encodeURIComponent(state)}`;

      const authWindow = window.open(
        authUrl,
        'spotify_oauth_popup',
        'width=540,height=720,menubar=no,toolbar=no'
      );

      if (!authWindow) {
        setErrorMsg('Pop-up was blocked. Allow pop-ups for this site to connect Spotify.');
        setIsConnecting(false);
      }
    } catch {
      setErrorMsg('Failed starting Spotify authorization');
      setIsConnecting(false);
    }
  };

  const handleSelectDevice = async (deviceId: string, deviceName: string) => {
    const { ok } = await apiJson('/api/spotify/device', {
      method: 'POST',
      body: JSON.stringify({ deviceId, deviceName }),
    });
    if (ok) {
      void fetchStatus();
      void fetchDevices();
    }
  };

  const handleDisconnect = async () => {
    await apiJson('/api/spotify/disconnect', { method: 'POST' });
    void fetchStatus();
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setErrorMsg(null);
    try {
      const { ok, data } = await apiJson(
        `/api/spotify/search?q=${encodeURIComponent(searchQuery.trim())}`
      );
      if (ok) {
        setSearchResults(data.tracks || []);
      } else {
        setErrorMsg(data.error || 'Search failed');
      }
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Spotify Connect"
      subtitle="Plays even when locked · PKCE OAuth"
      variant="sheet"
    >
      <div className="space-y-4 pb-2">
        <div className="liquid-glass-inner px-3.5 py-2.5 rounded-[16px] flex items-center gap-2 text-[12px] text-white/75">
          <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <span>
            Spotify Connect runs on your native Spotify app and keeps playing even when your phone is locked. Requires Premium (up to 5 allowlisted accounts in Spotify Dev Mode).
          </span>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-[18px] bg-rose-500/15 text-[12px] text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successNotice && (
          <div className="liquid-glass-inner p-3.5 rounded-[18px] text-[12px] text-white/90 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
            <span>{successNotice}</span>
          </div>
        )}

        {!isConfigured && (
          <div className="liquid-glass-inner p-4 rounded-[22px] space-y-2.5 text-[12px] text-white/68">
            <div className="font-medium text-white/92">Server Setup Needed</div>
            <p className="leading-relaxed">
              Add <code className="text-white/90">SPOTIFY_CLIENT_ID</code> to your server environment variables and register this Redirect URI in the Spotify Developer Dashboard (no Client Secret needed — PKCE is used):
            </p>
            <div className="flex items-center gap-2 p-2.5 bg-black/30 rounded-[14px]">
              <code className="text-[11px] flex-1 truncate select-all" style={{ color: 'var(--accent)' }}>
                {redirectUri}
              </code>
              <button
                type="button"
                onClick={handleCopyRedirect}
                className="liquid-glass-inner glass-press px-3 py-1.5 rounded-full text-[11px] font-medium text-white/88 flex items-center gap-1 cursor-pointer"
              >
                {copiedRedirect ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedRedirect ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Dual Accounts Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="liquid-glass-inner p-4 rounded-[22px] space-y-2">
            <div className="flex items-center justify-between">
              <span className="type-micro">You</span>
              {isConnected ? (
                <span className="flex items-center gap-1 text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="text-[11px] text-white/44">Disconnected</span>
              )}
            </div>

            {isConnected ? (
              <div className="space-y-1">
                <div className="text-[13px] font-medium text-white/94 truncate">{myUserData?.displayName}</div>
                <div className="text-[11px]" style={{ color: 'var(--accent)' }}>
                  {myUserData?.isPremium ? 'Spotify Premium' : 'Free Account'}
                </div>
                {myUserData?.deviceName && (
                  <div className="text-[11px] text-white/52 truncate">Target: {myUserData.deviceName}</div>
                )}
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleStartOAuth}
                    className="text-[11px] underline cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    Re-login
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="text-[11px] text-rose-300 hover:text-rose-200 flex items-center gap-1 cursor-pointer"
                  >
                    <LogOut className="w-3 h-3" /> Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStartOAuth}
                disabled={isConnecting || !isConfigured}
                className="glass-press w-full mt-1 py-2.5 px-4 rounded-full font-medium text-[12px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
              >
                <span>{isConnecting ? 'Opening Spotify…' : 'Connect Spotify'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="liquid-glass-inner p-4 rounded-[22px] space-y-2">
            <div className="flex items-center justify-between">
              <span className="type-micro">Partner</span>
              {partnerUserData?.connected ? (
                <span className="flex items-center gap-1 text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="text-[11px] text-white/44">Not linked</span>
              )}
            </div>

            {partnerUserData?.connected ? (
              <div className="space-y-1">
                <div className="text-[13px] font-medium text-white/94 truncate">{partnerUserData.displayName}</div>
                <div className="text-[11px]" style={{ color: 'var(--accent)' }}>
                  {partnerUserData.isPremium ? 'Spotify Premium' : 'Free Account'}
                </div>
                {partnerUserData.deviceName && (
                  <div className="text-[11px] text-white/52 truncate">Target: {partnerUserData.deviceName}</div>
                )}
              </div>
            ) : (
              <p className="text-[12px] text-white/52 leading-relaxed">
                Have your partner open Spotify Connect on their phone to link their account in this room.
              </p>
            )}
          </div>
        </div>

        {/* Target Device Picker */}
        {isConnected && (
          <div className="liquid-glass-inner p-4 rounded-[22px] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-white/92">
                <Radio className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Active Playback Device</span>
              </div>
              <button
                type="button"
                onClick={fetchDevices}
                disabled={loadingDevices}
                className="flex items-center gap-1 text-[11px] disabled:opacity-50 cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <RefreshCw className={`w-3 h-3 ${loadingDevices ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {devices.length === 0 ? (
              <div className="p-3 bg-black/25 rounded-[16px] text-[12px] text-white/58 space-y-1">
                <p className="font-medium text-white/82">No active Spotify device found</p>
                <p>Open Spotify on your phone, play any song for 1 second, then tap Refresh.</p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto thin-scroll">
                {devices.map((dev) => {
                  const selected = myUserData?.deviceId === dev.id;
                  return (
                    <button
                      key={dev.id}
                      type="button"
                      onClick={() => handleSelectDevice(dev.id, dev.name)}
                      className="glass-press w-full flex items-center justify-between p-2.5 rounded-[16px] text-left transition cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'rgba(255, 255, 255, 0.04)',
                      }}
                    >
                      <div className="flex items-center gap-2.5">
                        {dev.type === 'Smartphone' ? (
                          <Smartphone className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                        ) : (
                          <Laptop className="w-4 h-4 text-white/54" />
                        )}
                        <div>
                          <div className="text-[12px] font-medium text-white/92">{dev.name}</div>
                          <div className="text-[11px] text-white/48 capitalize">{dev.type}</div>
                        </div>
                      </div>
                      {selected && (
                        <span className="text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                          Selected
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Track Search */}
        {isConnected && (
          <div className="space-y-3">
            <form onSubmit={handleSearch} className="space-y-2">
              <label className="type-micro block">Search Spotify &amp; Play Together</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-white/42 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search song title or artist..."
                    className="liquid-glass-inner w-full pl-10 pr-3.5 py-2.5 min-h-[42px] rounded-full text-[13px] text-white/94 placeholder:text-white/40"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching || !searchQuery.trim()}
                  className="liquid-glass-inner glass-press px-4 py-2 rounded-full text-[12px] font-medium text-white/90 disabled:opacity-40 cursor-pointer"
                >
                  {isSearching ? '…' : 'Search'}
                </button>
              </div>
            </form>

            {searchResults.length > 0 && (
              <div className="max-h-48 overflow-y-auto thin-scroll space-y-1.5 pr-1">
                {searchResults.map((track) => (
                  <div
                    key={track.id}
                    className="liquid-glass-inner flex items-center justify-between gap-3 p-2.5 rounded-[18px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {track.album?.images?.[2]?.url ? (
                        <img
                          src={track.album.images[2].url}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-[10px] object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-[10px] bg-white/[0.06] flex items-center justify-center shrink-0">
                          <Music2 className="w-4 h-4 text-white/45" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-white/94 truncate">{track.name}</div>
                        <div className="text-[11px] text-white/52 truncate">
                          {track.artists.map((a: any) => a.name).join(', ')}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectTrack({
                          id: track.id,
                          trackKey: `spotify:${track.uri}`,
                          title: track.name,
                          artist: track.artists.map((a: any) => a.name).join(', '),
                          durationMs: track.duration_ms,
                          albumArtUrl: track.album?.images?.[0]?.url,
                          sourceType: 'spotify',
                          spotifyUri: track.uri,
                        });
                        onClose();
                      }}
                      className="glass-press px-3 py-1.5 rounded-full font-medium text-[11px] flex items-center gap-1 shrink-0 cursor-pointer"
                      style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Play Both</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onSwitchToTestSource();
            onClose();
          }}
          className="liquid-glass-inner glass-press w-full py-3 px-4 rounded-full text-[12px] font-medium text-white/70 hover:text-white/94 text-center cursor-pointer"
        >
          Switch back to Built-in Web Audio
        </button>
      </div>
    </LiquidGlassSheet>
  );
};
