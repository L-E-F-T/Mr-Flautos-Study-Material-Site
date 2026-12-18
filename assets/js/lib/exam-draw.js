/**
 * Practice tests drawn like the real exam.
 *
 * CompTIA gives each exam domain a weight (the "weight" in objectives.json, the percent of the
 * exam it makes up). A test drawn evenly from the checked topics follows the question bank
 * instead: in A+ Core 1 on 2026-12-17, domain 3.0 held 36% of the questions but is 25% of the
 * exam. So when the checked topics span two or more domains, the test's count is shared out
 * first, then questions are picked at random:
 *   1. Domains: each checked domain gets its exam weight. A domain only partly checked keeps the
 *      part of its weight its checked questions make up. The shares are scaled up to the count.
 *   2. A domain gives at most a third of its checked questions to one test while other domains
 *      can take the rest by weight (Security+ on 2026-12-17: domain 1.0 had 18 questions, and
 *      its full share would have put about 13 of them in every 90-question test). When every
 *      domain is at that line, the test still gets its full count.
 *   3. Objectives: a domain's share is split over its checked objectives by how many questions
 *      each has. CompTIA gives no objective weights, so the bank stands in for them.
 *   4. Questions: picked at random inside each objective.
 * The picks are shuffled, so the domains are mixed through the test. A count of the whole pool
 * takes every question.
 *
 * A test on one domain, and any "Textbook unit" test, stays an even draw from the checked
 * topics: a unit or a lesson is studied the way the textbook groups it.
 *
 * This is a file of its own on purpose: GitHub Pages lets a browser keep a script for 10
 * minutes, so new code never imports a new name from a file an old copy of the site has cached.
 */
import { randomInt, shuffle, sample } from './random.js';
import { leavesUnder, ancestorAtDepth } from './taxonomy.js';

/** A random number in [0, 1). */
const unitRandom = () => randomInt(0x40000000) / 0x40000000;

/**
 * Share `count` out among groups of { weight, cap } in proportion to weight, never giving a
 * group more than its cap. Returns the number for each group, in the same order.
 *
 * Each group gets the whole part of its exact share, and the seats left over go one each to
 * groups picked at random, each with a chance equal to the fraction it was owed (systematic
 * sampling). So a group owed 2.3 gets 2 or 3, and 2.3 on average over many tests. Rounding the
 * largest fractions up instead would give the same groups the same seats in every short test,
 * and a small objective would never be asked in one.
 */
export function apportion(count, groups) {
  const out = groups.map(() => 0);
  let left = Math.max(0, Math.floor(Number(count) || 0));
  let open = groups.map((group, i) => i).filter((i) => groups[i].cap > 0 && groups[i].weight > 0);
  while (left > 0 && open.length) {
    const total = open.reduce((sum, i) => sum + groups[i].weight, 0);
    // A group whose share reaches its cap takes its cap; the rest is shared again.
    const full = open.filter((i) => (left * groups[i].weight) / total >= groups[i].cap);
    if (full.length) {
      for (const i of full) {
        out[i] = groups[i].cap;
        left -= groups[i].cap;
      }
      open = open.filter((i) => !full.includes(i));
      continue;
    }
    const shares = shuffle(open.map((i) => {
      const exact = (left * groups[i].weight) / total;
      return { i, whole: Math.floor(exact), part: exact - Math.floor(exact) };
    }));
    let given = 0;
    for (const share of shares) {
      out[share.i] += share.whole;
      given += share.whole;
    }
    // Systematic sampling: lay the fractions end to end, then take one seat at every whole
    // step from a random start. A fraction under 1 holds at most one step.
    const start = unitRandom();
    let edge = 0;
    const missed = [];
    for (const share of shares) {
      const next = edge + share.part;
      const steps = Math.ceil(next - start) - Math.ceil(edge - start);
      if (steps > 0 && given < left) {
        out[share.i] += 1;
        given += 1;
      } else if (share.part > 0) {
        missed.push(share);
      }
      edge = next;
    }
    // Rounding in the sums can leave a seat over: it goes to the largest fraction not yet served.
    missed.sort((a, b) => b.part - a.part);
    for (let k = 0; given < left && k < missed.length; k += 1) {
      out[missed[k].i] += 1;
      given += 1;
    }
    left = 0;
  }
  return out;
}

/**
 * Pick `count` question ids by exam weight from the "Exam objective" selection tree.
 *   tree: the practice page's objective tree (domain, objective, sub-objective)
 *   selectedLeafIds: the checked leaves
 *   objectiveRoots, objectiveIndex: the exam's objective taxonomy (domain weights live there)
 *   questionById: to read each question's own objective tags
 * Returns null when the checked topics are in one domain, or a checked domain has no weight,
 * so the caller draws evenly instead.
 */
export function drawByExamWeight({ count, tree, selectedLeafIds, objectiveRoots, objectiveIndex, questionById }) {
  const weightOf = new Map(objectiveRoots.map((domain) => [domain.id, domain.weight]));
  const bankOf = new Map(tree.roots.map((domain) => [domain.id, domain.total]));

  // Every leaf belongs to one group: the objective above it, or the domain's own "General" leaf.
  const groupOfLeaf = new Map();
  const groups = new Map();
  for (const domain of tree.roots) {
    for (const part of domain.children) {
      groups.set(part.id, { domainId: domain.id, ids: [] });
      for (const leaf of leavesUnder(part)) groupOfLeaf.set(leaf.id, part.id);
    }
  }

  // The groups each pooled question is checked under (almost always one).
  const checkedGroups = new Map();
  for (const leafId of selectedLeafIds) {
    const leaf = tree.leaves.get(leafId);
    const groupId = groupOfLeaf.get(leafId);
    if (!leaf || !groupId) continue;
    for (const id of leaf.itemIds) {
      if (!checkedGroups.has(id)) checkedGroups.set(id, new Set());
      checkedGroups.get(id).add(groupId);
    }
  }

  // A question tagged under two checked groups counts once, in the first of its own tags.
  const groupOfTag = (tag) => {
    const node = ancestorAtDepth(objectiveIndex, tag, 2);
    if (!node) return null;
    return node.kind === 'domain' ? `${node.id}#general` : node.id;
  };
  for (const [id, under] of checkedGroups) {
    const question = questionById.get(id);
    const own = ((question && question.objectives) || []).map(groupOfTag).find((groupId) => under.has(groupId));
    groups.get(own || [...under][0]).ids.push(id);
  }

  const domains = new Map();
  for (const group of groups.values()) {
    if (!group.ids.length) continue;
    if (!domains.has(group.domainId)) domains.set(group.domainId, []);
    domains.get(group.domainId).push(group);
  }
  if (domains.size < 2) return null;
  const list = [...domains].map(([domainId, parts]) => {
    const pooled = parts.reduce((sum, group) => sum + group.ids.length, 0);
    return { parts, pooled, weight: (weightOf.get(domainId) * pooled) / bankOf.get(domainId) };
  });
  if (list.some((domain) => !(domain.weight > 0))) return null;

  // At most a third of each domain's checked questions first; only if that leaves the test
  // short do the domains give more, by weight again.
  const first = apportion(count, list.map((domain) => ({
    weight: domain.weight,
    cap: Math.max(1, Math.floor(domain.pooled / 3)),
  })));
  const short = Math.max(0, Math.floor(Number(count) || 0)) - first.reduce((sum, n) => sum + n, 0);
  const more = short > 0
    ? apportion(short, list.map((domain, d) => ({ weight: domain.weight, cap: domain.pooled - first[d] })))
    : list.map(() => 0);

  const picked = list.flatMap((domain, d) => {
    const perGroup = apportion(first[d] + more[d], domain.parts.map((group) => ({ weight: group.ids.length, cap: group.ids.length })));
    return domain.parts.flatMap((group, g) => sample(group.ids, perGroup[g]));
  });
  return shuffle(picked);
}
