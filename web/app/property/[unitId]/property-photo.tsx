"use client";

import { useState } from "react";
import styles from "./property-detail.module.css";

export default function PropertyPhoto({
  photoUrl,
  project,
  photosRequestUrl,
}: {
  photoUrl?: string;
  project: string;
  photosRequestUrl: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();

  if (photoUrl && failedUrl !== photoUrl) {
    return (
      <figure className={styles.photo}>
        <img
          src={photoUrl}
          alt={project + " listing photo"}
          fetchPriority="high"
          onError={() => setFailedUrl(photoUrl)}
        />
        <figcaption>
          <a href={photoUrl} target="_blank" rel="noopener noreferrer">View full photo</a>
        </figcaption>
      </figure>
    );
  }

  return (
    <div className={styles.photoRequest}>
      <div className={styles.photoEmblem} aria-hidden="true"><span /></div>
      <h2>Photos and walkthrough</h2>
      <p>Request the latest unit photos and a video tour from TLC.</p>
      <a href={photosRequestUrl} target="_blank" rel="noopener noreferrer">Request Photos</a>
    </div>
  );
}
