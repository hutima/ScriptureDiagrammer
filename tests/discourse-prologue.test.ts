import { describe, expect, it } from 'vitest';
import type { DiscourseUnit } from '@/domain/schema';
import { groupUnderChapters } from '@/domain/discourse/build';

describe('a Septuagint prologue', () => {
  it('is headed Prologue, not Chapter 0', () => {
    const leaves = ['0:1', '1:1'].map((ref) => ({ id: ref, refStart: ref, refEnd: ref }) as DiscourseUnit);
    expect(groupUnderChapters(leaves).flatMap((u) => u.label ?? [])).toEqual(['Prologue', 'Chapter 1']);
  });
});
