import React, { useEffect, useState } from 'react';
import { Check, Copy, MapPin, RefreshCw, Users } from 'lucide-react';
import type { CharacterSheet, LocationSheet, StudioProject } from '../types/studio';
import { copyTextToClipboard } from '../lib/studioExport';

interface SheetsViewProps {
  project: StudioProject;
  onApplySheets: (characters: CharacterSheet[], locations: LocationSheet[]) => void;
  onNotify: (message: string, tone?: 'ok' | 'err') => void;
}

export const SheetsView: React.FC<SheetsViewProps> = ({ project, onApplySheets, onNotify }) => {
  const [characters, setCharacters] = useState<CharacterSheet[]>(project.characters);
  const [locations, setLocations] = useState<LocationSheet[]>(project.locations);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hasEdits, setHasEdits] = useState(false);

  useEffect(() => {
    setCharacters(project.characters);
    setLocations(project.locations);
    setHasEdits(false);
  }, [project.id, project.characters, project.locations]);

  const handleCharChange = (id: string, field: keyof CharacterSheet, value: string) => {
    setCharacters((prev) => prev.map((c) => (c.id === id ? { ...c, [field]: value } : c)));
    setHasEdits(true);
  };

  const handleLocChange = (id: string, field: keyof LocationSheet, value: string) => {
    setLocations((prev) => prev.map((l) => (l.id === id ? { ...l, [field]: value } : l)));
    setHasEdits(true);
  };

  const handleCopyAnchor = async (id: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(id);
      onNotify("Description d'ancre copiée.");
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } else {
      onNotify('Impossible de copier automatiquement.', 'err');
    }
  };

  const handleReapply = () => {
    onApplySheets(characters, locations);
    setHasEdits(false);
  };

  const countScenesWithChar = (name: string) =>
    project.scenes.filter((s) =>
      s.charactersPresent.some((n) => n.toLowerCase() === name.trim().toLowerCase())
    ).length;

  const countScenesWithLoc = (name: string) =>
    project.scenes.filter((s) => s.locationName.toLowerCase() === name.trim().toLowerCase()).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border-subtle pb-5">
        <div className="space-y-1.5">
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-gold">
            Cohérence visuelle · {project.characters.length} personnages · {project.locations.length} lieux
          </p>
          <h2 className="text-2xl sm:text-3xl font-display font-semibold text-ivory">
            Fiches personnages et décors
          </h2>
          <p className="text-sm text-stone max-w-2xl leading-relaxed">
            Chaque description anglaise fixe est réinjectée automatiquement dans toutes les scènes
            correspondantes pour conserver les mêmes visages, coiffures et vêtements.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReapply}
          className={`w-full md:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
            hasEdits
              ? 'bg-crimson hover:bg-crimson-hover text-ivory shadow-lg shadow-crimson/20'
              : 'border border-border-strong bg-surface-elevated hover:border-gold/50 text-ivory'
          }`}
        >
          <RefreshCw className="w-4 h-4 text-gold" />
          Réappliquer aux scènes
        </button>
      </div>

      <section className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
          <Users className="w-4 h-4 text-gold" />
          <h3>Personnages principaux</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {characters.map((char) => {
            const appearances = countScenesWithChar(char.name);
            return (
              <article
                key={char.id}
                className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <input
                      type="text"
                      aria-label="Nom du personnage"
                      value={char.name}
                      onChange={(e) => handleCharChange(char.id, 'name', e.target.value)}
                      className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-2.5 py-1 font-display text-lg font-semibold text-ivory"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        aria-label="Rôle"
                        placeholder="Rôle"
                        value={char.role}
                        onChange={(e) => handleCharChange(char.id, 'role', e.target.value)}
                        className="rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-2 py-1 text-[11px] font-mono text-gold"
                      />
                      <input
                        type="text"
                        aria-label="Âge"
                        placeholder="Âge"
                        value={char.age}
                        onChange={(e) => handleCharChange(char.id, 'age', e.target.value)}
                        className="rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-2 py-1 text-[11px] font-mono text-gold"
                      />
                    </div>
                    <p className="text-[11px] font-mono text-stone-dim tabular-nums">
                      {appearances} {appearances > 1 ? 'scènes' : 'scène'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyAnchor(char.id, char.promptAnchorEn)}
                    className="shrink-0 min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border-strong hover:border-gold/50 text-xs sm:text-sm text-ivory transition-colors cursor-pointer"
                  >
                    {copiedId === char.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-gold" />
                        Copié
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-gold" />
                        Copier l&apos;ancre
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-stone-dim">
                      Traits du visage
                    </label>
                    <textarea
                      rows={2}
                      value={char.facialTraits}
                      onChange={(e) => handleCharChange(char.id, 'facialTraits', e.target.value)}
                      className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-3 py-2 text-xs text-ivory leading-relaxed resize-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-stone-dim">
                      Coiffure
                    </label>
                    <textarea
                      rows={2}
                      value={char.hairstyle}
                      onChange={(e) => handleCharChange(char.id, 'hairstyle', e.target.value)}
                      className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-3 py-2 text-xs text-ivory leading-relaxed resize-none"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-stone-dim">
                    Vêtements récurrents
                  </label>
                  <input
                    type="text"
                    value={char.wardrobe}
                    onChange={(e) => handleCharChange(char.id, 'wardrobe', e.target.value)}
                    className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-3 py-2 text-xs text-ivory"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-stone-dim">
                    Accessoires distinctifs
                  </label>
                  <input
                    type="text"
                    placeholder="Ex. montre dorée, lunettes rondes, pendentif..."
                    value={char.accessories ?? ''}
                    onChange={(e) => handleCharChange(char.id, 'accessories', e.target.value)}
                    className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-3 py-2 text-xs text-ivory"
                  />
                </div>

                <div className="space-y-1.5 pt-2 border-t border-border-subtle">
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-gold">
                    Ancre visuelle fixe (EN — réinjectée dans les prompts)
                  </label>
                  <textarea
                    rows={3}
                    value={char.promptAnchorEn}
                    onChange={(e) => handleCharChange(char.id, 'promptAnchorEn', e.target.value)}
                    className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-3 py-2.5 font-mono text-[11px] sm:text-xs text-ivory/90 leading-relaxed resize-y"
                  />
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
          <MapPin className="w-4 h-4 text-gold" />
          <h3>Décors et lieux clés</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {locations.map((loc) => {
            const appearances = countScenesWithLoc(loc.name);
            return (
              <article
                key={loc.id}
                className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <input
                      type="text"
                      aria-label="Nom du lieu"
                      value={loc.name}
                      onChange={(e) => handleLocChange(loc.id, 'name', e.target.value)}
                      className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-2.5 py-1 font-display text-lg font-semibold text-ivory"
                    />
                    <p className="text-[11px] font-mono text-gold tabular-nums">
                      {appearances} {appearances > 1 ? 'scènes' : 'scène'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyAnchor(loc.id, loc.promptAnchorEn)}
                    className="shrink-0 min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border-strong hover:border-gold/50 text-xs sm:text-sm text-ivory transition-colors cursor-pointer"
                  >
                    {copiedId === loc.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-gold" />
                        Copié
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-gold" />
                        Copier l&apos;ancre
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-stone-dim">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={loc.description}
                    onChange={(e) => handleLocChange(loc.id, 'description', e.target.value)}
                    className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-3 py-2 text-xs text-ivory leading-relaxed resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-stone-dim">
                      Palette de couleurs
                    </label>
                    <input
                      type="text"
                      placeholder="Ex. ocre chaud, ombre bleutée, or"
                      value={loc.colorPalette ?? ''}
                      onChange={(e) => handleLocChange(loc.id, 'colorPalette', e.target.value)}
                      className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-3 py-2 text-xs text-ivory"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-stone-dim">
                      Éclairage
                    </label>
                    <input
                      type="text"
                      placeholder="Ex. clair-obscur tamisé, lampe chaude"
                      value={loc.lighting ?? ''}
                      onChange={(e) => handleLocChange(loc.id, 'lighting', e.target.value)}
                      className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-3 py-2 text-xs text-ivory"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-stone-dim">
                    Atmosphère
                  </label>
                  <input
                    type="text"
                    value={loc.atmosphere}
                    onChange={(e) => handleLocChange(loc.id, 'atmosphere', e.target.value)}
                    className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-3 py-2 text-xs text-ivory"
                  />
                </div>

                <div className="space-y-1.5 pt-2 border-t border-border-subtle">
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-gold">
                    Ancre visuelle fixe (EN — réinjectée dans les prompts)
                  </label>
                  <textarea
                    rows={3}
                    value={loc.promptAnchorEn}
                    onChange={(e) => handleLocChange(loc.id, 'promptAnchorEn', e.target.value)}
                    className="w-full rounded-lg bg-obsidian border border-border-subtle focus:border-gold px-3 py-2.5 font-mono text-[11px] sm:text-xs text-ivory/90 leading-relaxed resize-y"
                  />
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
};
