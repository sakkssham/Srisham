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
import { SkeletonList, StaggerItem, StaggerList } from './ui/MotionPrimitives.js';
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
      subtitle="Plays while locked · PKCE sign-in"
      variant="sheet"
    >
      <div className="space-y-6 pb-2">
        <div className="surface-card px-4 py-3 rounded-[20px] flex items-start gap-2.5 text-[13px] text-white/62 leading-relaxed">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent)]" strokeWidth={1.6} />
          <span>
            Spotify Connect runs on your native Spotify app and keeps playing even when your phone is locked. Requires Spotify Premium.
          </span>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-[12px] bg-[#1A1215] border border-rose-400/25 text-[13px] text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" strokeWidth={1.6} />
            <span>{errorMsg}</span>
          </div>
        )}

        {successNotice && (
          <div className="surface-card p-3.5 rounded-[12px] text-[13px] text-white flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent)]" strokeWidth={1.6} />
            <span>{successNotice}</span>
          </div>
        )}

        {!isConfigured && (
          <div className="surface-card p-4 rounded-[20px] space-y-3 text-[13px] text-white/62">
            <div className="font-medium text-white">Server setup needed</div>
            <p className="leading-relaxed">
              Add <code className="text-white">SPOTIFY_CLIENT_ID</code> to your server environment variables and register this redirect URI in the Spotify Developer Dashboard (no client secret needed — PKCE is used):
            </p>
            <div className="flex items-center gap-2 p-2.5 bg-[#09090B] border border-white/[0.08] rounded-[12px]">
              <code className="text-[13px] flex-1 truncate select-all text-[var(--accent)]">
                {redirectUri}
              </code>
              <button
                type="button"
                onClick={handleCopyRedirect}
                className="surface-control glass-press px-3 py-1.5 rounded-full text-[13px] font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                {copiedRedirect ? (
                  <Check className="w-3.5 h-3.5" strokeWidth={1.6} />
                ) : (
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.6} />
                )}
                <span>{copiedRedirect ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Dual Accounts Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="surface-card p-4 rounded-[20px] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="type-caption text-white/62">You</span>
              {isConnected ? (
                <span className="flex items-center gap-1 text-[13px] font-medium text-[var(--accent)]">
                  <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.6} /> Connected
                </span>
              ) : (
                <span className="text-[13px] text-white/38">Disconnected</span>
              )}
            </div>

            {isConnected ? (
              <div className="space-y-1.5">
                <div className="text-[14px] font-medium text-white truncate">{myUserData?.displayName}</div>
                <div className="text-[13px] text-[var(--accent)]">
                  {myUserData?.isPremium ? 'Spotify Premium' : 'Free account'}
                </div>
                {myUserData?.deviceName && (
                  <div className="text-[13px] text-white/62 truncate">Target: {myUserData.deviceName}</div>
                )}
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleStartOAuth}
                    className="text-[13px] underline cursor-pointer text-[var(--accent)]"
                  >
                    Re-login
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="text-[13px] text-rose-300 hover:text-rose-200 flex items-center gap-1 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" strokeWidth={1.6} /> Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStartOAuth}
                disabled={isConnecting || !isConfigured}
                className="glass-press w-full mt-1 py-2.5 px-4 rounded-full font-medium text-[14px] bg-white text-[#09090B] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <span>{isConnecting ? 'Opening Spotify…' : 'Connect Spotify'}</span>
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.6} />
              </button>
            )}
          </div>

          <div className="surface-card p-4 rounded-[20px] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="type-caption text-white/62">Partner</span>
              {partnerUserData?.connected ? (
                <span className="flex items-center gap-1 text-[13px] font-medium text-[var(--accent)]">
                  <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.6} /> Connected
                </span>
              ) : (
                <span className="text-[13px] text-white/38">Not linked</span>
              )}
            </div>

            {partnerUserData?.connected ? (
              <div className="space-y-1.5">
                <div className="text-[14px] font-medium text-white truncate">{partnerUserData.displayName}</div>
                <div className="text-[13px] text-[var(--accent)]">
                  {partnerUserData.isPremium ? 'Spotify Premium' : 'Free account'}
                </div>
                {partnerUserData.deviceName && (
                  <div className="text-[13px] text-white/62 truncate">Target: {partnerUserData.deviceName}</div>
                )}
              </div>
            ) : (
              <p className="text-[13px] text-white/62 leading-relaxed">
                Have your partner open Spotify Connect on their phone to link their account in this room.
              </p>
            )}
          </div>
        </div>

        {/* Target Device Picker */}
        {isConnected && (
          <div className="surface-card p-4 rounded-[20px] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[14px] font-medium text-white">
                <Radio className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} />
                <span>Active playback device</span>
              </div>
              <button
                type="button"
                onClick={fetchDevices}
                disabled={loadingDevices}
                className="flex items-center gap-1.5 text-[13px] text-[var(--accent)] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingDevices ? 'animate-spin' : ''}`} strokeWidth={1.6} />
                <span>Refresh</span>
              </button>
            </div>

            {loadingDevices && devices.length === 0 ? (
              <SkeletonList rows={2} compact />
            ) : devices.length === 0 ? (
              <div className="p-3.5 bg-[#09090B] border border-white/[0.08] rounded-[12px] text-[13px] text-white/62 space-y-1">
                <p className="font-medium text-white">No active Spotify device found</p>
                <p>Open Spotify on your phone, play any song for 1 second, then tap Refresh.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-40 overflow-y-auto thin-scroll">
                {devices.map((dev) => {
                  const selected = myUserData?.deviceId === dev.id;
                  return (
                    <button
                      key={dev.id}
                      type="button"
                      onClick={() => handleSelectDevice(dev.id, dev.name)}
                      className={`glass-press w-full flex items-center justify-between p-3 rounded-[12px] text-left transition cursor-pointer border ${
                        selected
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40'
                          : 'bg-[#09090B] border-white/[0.08] hover:border-white/[0.16]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {dev.type === 'Smartphone' ? (
                          <Smartphone className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} />
                        ) : (
                          <Laptop className="w-4 h-4 text-white/62" strokeWidth={1.6} />
                        )}
                        <div>
                          <div className="text-[14px] font-medium text-white">{dev.name}</div>
                          <div className="text-[13px] text-white/38 capitalize">{dev.type}</div>
                        </div>
                      </div>
                      {selected && (
                        <span className="text-[13px] font-medium text-[var(--accent)]">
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
              <label className="type-caption text-white/62 block">Search Spotify and play together</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-white/38 absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.6} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search song title or artist..."
                    className="surface-control w-full pl-10 pr-3.5 py-2.5 min-h-[44px] rounded-[12px] text-base text-white placeholder:text-white/38"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching || !searchQuery.trim()}
                  className="surface-control glass-press min-h-[44px] px-4 py-2 rounded-[12px] text-[14px] font-medium text-white disabled:opacity-40 cursor-pointer"
                >
                  {isSearching ? 'Searching…' : 'Search'}
                </button>
              </div>
            </form>

            {isSearching ? (
              <SkeletonList rows={3} compact />
            ) : searchResults.length > 0 ? (
              <StaggerList className="max-h-56 overflow-y-auto thin-scroll space-y-2 pr-1">
                {searchResults.map((track, idx) => (
                  <StaggerItem key={track.id} index={idx}>
                    <div className="surface-card flex items-center justify-between gap-3 p-3 rounded-[12px]">
                      <div className="flex items-center gap-3 min-w-0">
                        {track.album?.images?.[2]?.url ? (
                          <img
                            src={track.album.images[2].url}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-[12px] object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-[12px] bg-[#09090B] border border-white/[0.08] flex items-center justify-center shrink-0">
                            <Music2 className="w-4 h-4 text-white/38" strokeWidth={1.6} />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-[14px] font-medium text-white truncate">{track.name}</div>
                          <div className="text-[13px] text-white/62 truncate">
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
                        className="glass-press min-h-[44px] px-4 py-2 rounded-full font-medium text-[13px] bg-white text-[#09090B] flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" strokeWidth={1.6} />
                        <span>Play</span>
                      </button>
                    </div>
                  </StaggerItem>
                ))}
              </StaggerList>
            ) : null}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onSwitchToTestSource();
            onClose();
          }}
          className="surface-control glass-press min-h-[46px] w-full py-3 px-4 rounded-full text-[14px] font-medium text-white/62 hover:text-white text-center cursor-pointer"
        >
          Switch back to built-in web audio
        </button>
      </div>
    </LiquidGlassSheet>
  );
};
