import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { TagInput } from '@/components/ui/misc';
import { Avatar } from '@/components/ui/misc';
import { Alert } from '@/components/ui/feedback';
import { TECHNOLOGIES, techLabel } from '@/lib/technologies';

const INTEREST_SUGGESTIONS = ['fintech', 'healthtech', 'edtech', 'ai', 'climate', 'web3', 'social impact', 'gaming'].map((v) => ({ value: v, label: v }));

export function profileToForm(profile = {}) {
  return {
    fullName: profile.fullName ?? '',
    profileImage: profile.profileImage ?? '',
    college: profile.college ?? '',
    bio: profile.bio ?? '',
    skills: profile.skills ?? [],
    interests: profile.interests ?? [],
    availability: {
      status: profile.availability?.status ?? 'AVAILABLE',
      commitment: profile.availability?.commitment ?? 'FLEXIBLE',
      hoursPerWeek: profile.availability?.hoursPerWeek ?? '',
    },
    portfolioLinks: profile.portfolioLinks ?? [],
  };
}

function isUrl(v) {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateProfile(f) {
  const e = {};
  if (f.fullName.trim().length < 2) e.fullName = 'Enter your full name';
  if (f.college.trim().length < 2) e.college = 'Enter your college';
  if (!f.skills.length) e.skills = 'Add at least one skill';
  if (f.profileImage && !isUrl(f.profileImage)) e.profileImage = 'Enter a valid image URL';
  if (f.bio.length > 600) e.bio = 'Keep your bio under 600 characters';
  f.portfolioLinks.forEach((l, i) => {
    if (!l.label.trim() || !isUrl(l.url)) e[`portfolioLinks.${i}`] = 'Each link needs a label and a valid URL';
  });
  return e;
}

/** Shared by onboarding and Profile & Settings. Self-declared data only — GitHub evidence is shown separately. */
export function ProfileForm({ initial, onSubmit, submitLabel = 'Save profile', busy }) {
  const [form, setForm] = useState(() => profileToForm(initial));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    const next = validateProfile(form);
    setErrors(next);
    if (Object.keys(next).length) return;
    setFormError(null);
    try {
      await onSubmit({
        ...form,
        availability: {
          ...form.availability,
          hoursPerWeek: form.availability.hoursPerWeek === '' ? undefined : Number(form.availability.hoursPerWeek),
        },
      });
    } catch (err) {
      setFormError(err.message);
      setErrors(err.fieldErrors?.() ?? {});
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {formError && <Alert variant="error">{formError}</Alert>}
      <div className="flex items-center gap-4">
        <Avatar src={form.profileImage || initial?.profileImage} name={form.fullName} size="lg" />
        <Field label="Profile image URL" hint="Leave empty to use your GitHub avatar." error={errors.profileImage} className="flex-1">
          {(f) => <Input {...f} type="url" inputMode="url" placeholder="https://…" value={form.profileImage} onChange={(e) => set('profileImage', e.target.value)} />}
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" error={errors.fullName} required>
          {(f) => <Input {...f} value={form.fullName} onChange={(e) => set('fullName', e.target.value)} />}
        </Field>
        <Field label="College" error={errors.college} required>
          {(f) => <Input {...f} value={form.college} onChange={(e) => set('college', e.target.value)} />}
        </Field>
      </div>
      <Field label="Short bio" hint={`${form.bio.length}/600 · What do you love building?`} error={errors.bio}>
        {(f) => <Textarea {...f} maxLength={600} value={form.bio} onChange={(e) => set('bio', e.target.value)} />}
      </Field>
      <Field label="Technical skills (self-declared)" hint="Shown separately from your verified GitHub evidence. Press Enter to add." error={errors.skills} required>
        {(f) => (
          <TagInput id={f.id} describedBy={f['aria-describedby']} invalid={Boolean(errors.skills)} value={form.skills} onChange={(v) => set('skills', v)} suggestions={TECHNOLOGIES} formatLabel={techLabel} placeholder="React, Python, UI design…" />
        )}
      </Field>
      <Field label="Interests">
        {(f) => <TagInput id={f.id} value={form.interests} onChange={(v) => set('interests', v)} suggestions={INTEREST_SUGGESTIONS} placeholder="fintech, healthtech…" />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Availability" required>
          {(f) => (
            <Select {...f} value={form.availability.status} onChange={(e) => set('availability', { ...form.availability, status: e.target.value })}>
              <option value="AVAILABLE">Available</option>
              <option value="LIMITED">Limited</option>
              <option value="UNAVAILABLE">Not available</option>
            </Select>
          )}
        </Field>
        <Field label="Commitment">
          {(f) => (
            <Select {...f} value={form.availability.commitment} onChange={(e) => set('availability', { ...form.availability, commitment: e.target.value })}>
              <option value="FLEXIBLE">Flexible</option>
              <option value="FULL_TIME">Full-time</option>
              <option value="PART_TIME">Part-time</option>
              <option value="WEEKENDS">Weekends</option>
            </Select>
          )}
        </Field>
        <Field label="Hours / week">
          {(f) => <Input {...f} type="number" min="0" max="80" inputMode="numeric" value={form.availability.hoursPerWeek} onChange={(e) => set('availability', { ...form.availability, hoursPerWeek: e.target.value })} />}
        </Field>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Portfolio links</legend>
        {form.portfolioLinks.map((link, i) => (
          <div key={i} className="space-y-1">
            <div className="flex gap-2">
              <Input aria-label={`Link ${i + 1} label`} className="w-32" placeholder="Label" value={link.label} onChange={(e) => set('portfolioLinks', form.portfolioLinks.map((l, j) => (j === i ? { ...l, label: e.target.value } : l)))} />
              <Input aria-label={`Link ${i + 1} URL`} type="url" placeholder="https://…" value={link.url} onChange={(e) => set('portfolioLinks', form.portfolioLinks.map((l, j) => (j === i ? { ...l, url: e.target.value } : l)))} />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove link ${i + 1}`} onClick={() => set('portfolioLinks', form.portfolioLinks.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </div>
            {errors[`portfolioLinks.${i}`] && <p className="text-xs text-destructive">{errors[`portfolioLinks.${i}`]}</p>}
          </div>
        ))}
        {form.portfolioLinks.length < 6 && (
          <Button type="button" variant="outline" size="sm" onClick={() => set('portfolioLinks', [...form.portfolioLinks, { label: '', url: '' }])}>
            <Plus /> Add link
          </Button>
        )}
      </fieldset>
      <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={busy}>
        {busy ? 'Saving…' : submitLabel}
      </Button>
    </form>
  );
}
