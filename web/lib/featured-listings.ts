type ListingLocation = {
  projectName?: string;
  location?: string;
};

export function diversifyFeaturedListings<T extends ListingLocation>(listings: T[]): T[] {
  const groups = new Map<string, T[]>();

  for (const listing of listings) {
    const project = listing.projectName?.trim().toLowerCase();
    const locality = listing.location?.trim().toLowerCase();
    const key = JSON.stringify([project, locality]);
    const group = groups.get(key) ?? [];
    group.push(listing);
    groups.set(key, group);
  }

  // Preserve the source order within each building while giving each building an early slot.
  const featured: T[] = [];
  let position = 0;
  while (groups.size) {
    for (const [key, group] of groups) {
      featured.push(group[position]);
      if (position + 1 === group.length) groups.delete(key);
    }
    position += 1;
  }

  return featured;
}
