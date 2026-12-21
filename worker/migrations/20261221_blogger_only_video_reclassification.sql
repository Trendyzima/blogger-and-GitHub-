-- Correct the broad pre-classifier backfill: the public Reels index is Blogger-only.
-- Preserve metadata-classified rows that have no video URL in post HTML, but remove
-- rows that were marked only because their HTML mentioned a third-party video or a
-- generic file extension. Reapply the canonical Blogger markers for legacy uploads.
UPDATE blogger_public_posts
SET has_video=0
WHERE has_video=1
  AND (
    instr(lower(content_html),'youtube.com')>0 OR
    instr(lower(content_html),'youtube-nocookie.com')>0 OR
    instr(lower(content_html),'youtu.be/')>0 OR
    instr(lower(content_html),'vimeo.com/')>0 OR
    instr(lower(content_html),'.mp4')>0 OR
    instr(lower(content_html),'.m4v')>0 OR
    instr(lower(content_html),'.webm')>0 OR
    instr(lower(content_html),'.ogv')>0 OR
    instr(lower(content_html),'.ogg')>0
  )
  AND NOT (
    instr(lower(content_html),'blog_video_class')>0 OR
    instr(lower(content_html),'b-hbp-video')>0 OR
    instr(lower(content_html),'www.blogger.com/video.g?token=')>0 OR
    (
      (instr(lower(content_html),'blogger.googleusercontent.com')>0 OR
       instr(lower(content_html),'bp.blogspot.com')>0)
      AND (
        instr(lower(content_html),'.mp4')>0 OR
        instr(lower(content_html),'.m4v')>0 OR
        instr(lower(content_html),'.webm')>0 OR
        instr(lower(content_html),'.ogv')>0 OR
        instr(lower(content_html),'.ogg')>0 OR
        instr(lower(content_html),'/video/')>0
      )
    )
  );

UPDATE blogger_public_posts
SET has_video=1
WHERE has_video=0
  AND (
    instr(lower(content_html),'blog_video_class')>0 OR
    instr(lower(content_html),'b-hbp-video')>0 OR
    instr(lower(content_html),'www.blogger.com/video.g?token=')>0 OR
    (
      (instr(lower(content_html),'blogger.googleusercontent.com')>0 OR
       instr(lower(content_html),'bp.blogspot.com')>0)
      AND (
        instr(lower(content_html),'.mp4')>0 OR
        instr(lower(content_html),'.m4v')>0 OR
        instr(lower(content_html),'.webm')>0 OR
        instr(lower(content_html),'.ogv')>0 OR
        instr(lower(content_html),'.ogg')>0 OR
        instr(lower(content_html),'/video/')>0
      )
    )
  );
