-- Versioned public policy documents rendered through the dynamic policy viewer.
CREATE TABLE IF NOT EXISTS legal_documents (
  slug TEXT PRIMARY KEY CHECK(slug IN ('privacy','terms','blogger-media-policy')),
  title TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  version TEXT NOT NULL,
  content_html TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 1 CHECK(published IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO legal_documents(slug,title,effective_date,version,content_html,published) VALUES('privacy','Privacy Policy','12 December 2026','2026-12-22.1','<p class="muted">Effective date: 12 December 2026</p>
<h1>Privacy Policy</h1>
<p>This Privacy Policy explains how Testagram Social ("Testagram", "we", "us" or "our") handles information when you use <a href="https://blueski.top/">https://blueski.top/</a>, sign in with Google, connect a Blogger account, or use Testagram''s social features.</p>
<p class="notice"><strong>In brief:</strong> Testagram uses Google account information to authenticate you and, when you authorize it, to connect your Blogger account. Account and social-feature records are stored by our application infrastructure. We do not sell Google user data.</p>

<h2>1. Information we collect</h2>
<ul>
<li><strong>Google account information:</strong> when you sign in, we receive your Google account identifier, email address, email-verification status, display name, profile image and locale, to the extent Google supplies them and you authorize the sign-in.</li>
<li><strong>Blogger connection information:</strong> if you grant Blogger access, Testagram receives authorization to access Blogger resources within the scope shown on Google''s consent screen. We may retrieve the Blogger blogs available to your account and use the authorization to support blog connection and publishing features.</li>
<li><strong>Optional Gmail sending authorization:</strong> if you enable direct in-app Blogger image uploads, Testagram asks for the Google <code>gmail.send</code> permission. The feature uses it only to send the image you selected to the Blogger Post using email address you configured for your connected blog. Testagram does not use this permission to read your inbox or search your messages.</li>
<li><strong>Mail2Blogger posting address:</strong> the secret Blogger email-to-post address you enter is stored encrypted and is not shown again after saving. Anyone who obtains that address may be able to post to the associated Blogger blog, so keep it private and rotate it if exposed.</li>
<li><strong>Account and social activity:</strong> profile details you provide, follows, likes/reactions, reposts, bookmarks, replies, comments, community memberships, questions, answers, votes, reports, notifications and direct-message records.</li>
<li><strong>Content and media references:</strong> text and links you submit, and references/metadata for media hosted by Blogger. Blogger remains the canonical host for Blogger posts and their media.</li>
<li><strong>Technical and security information:</strong> session identifiers, request and security logs, timestamps, and basic device/browser information that may be present in service logs. Testagram does not ask for your precise location as a condition of using the service.</li>
</ul>

<h2>2. How we use information</h2>
<p>We use information to operate Testagram, authenticate accounts, maintain sessions, connect authorized Blogger blogs, enable publishing, display feeds and profiles, deliver social interactions and messages, provide notifications, prevent abuse, investigate reports, secure the service, troubleshoot errors and respond to support requests.</p>

<h2>3. Google API Services and Blogger data</h2>
<p>Testagram''s use and transfer to any other app of information received from Google APIs will comply with the Google API Services User Data Policy, including its Limited Use requirements. Google account data is used only to provide or improve user-facing features that are visible and relevant to the Testagram service, including sign-in and Blogger features you choose to use. We do not sell Google user data, use it for advertising, or use it to determine creditworthiness or for lending purposes.</p>
<p>Testagram requests Blogger authorization so a member can connect and use Blogger-related features. We do not request your Google password. You can revoke Testagram''s Google access from your Google Account''s third-party connections/security settings. Revoking access may stop Blogger-connected features from working.</p>
<p>Direct in-app image delivery is optional and uses a separate <code>gmail.send</code> authorization. When you select an image, Testagram sends that image as an email attachment from your connected Google account to the secret Blogger Post using email address you saved for the selected blog. Blogger then processes the email and creates a draft containing its hosted image. Testagram does not read Gmail messages, contacts or mailbox contents for this feature. Gmail and Blogger process the email and image under Google''s applicable terms and privacy policies. Video uploads continue through Blogger''s editor and do not use this Gmail sending feature.</p>

<h2>4. Storage, service providers and security</h2>
<p>Testagram uses Google to provide OAuth authentication and Blogger APIs, Cloudflare Workers and D1 for application/API processing and account/social records, and GitHub Pages/GitHub Actions for website delivery and deployment. These providers process information as needed to provide their services and under their applicable terms and privacy commitments.</p>
<p>Blogger refresh tokens and the separate Gmail send refresh token are encrypted before they are stored by the application. The Mail2Blogger posting address is also encrypted at rest. During an upload, the selected image is processed temporarily by the Testagram Worker and sent to Google Gmail for delivery to Blogger; D1 stores upload metadata and ownership records, not the image binary. Blogger remains the media host. Session identifiers are stored as hashes in the application database; the browser session cookie is configured as HttpOnly and Secure. Direct-message bodies are encrypted at rest by the application before database storage. This is <strong>not end-to-end encryption</strong>: the service processes message content and authorized service operations can decrypt it. Do not treat Testagram direct messages as a channel for highly sensitive secrets.</p>
<p>We use reasonable technical and organizational safeguards, but no internet service or storage system can be guaranteed completely secure.</p>

<h2>5. Sharing and disclosure</h2>
<p>We do not sell personal information. We share information only as needed to operate features you request (including Google/Blogger and infrastructure providers), to protect users and the service, to respond to valid legal process, or with your direction or consent. Public posts, public profile information and public community contributions may be visible to other users and the public. Direct messages are intended for their conversation participants, but—as explained above—are not end-to-end encrypted.</p>

<h2>6. Retention and deletion requests</h2>
<p>We retain account and social information while it is needed to provide the service, maintain security, resolve disputes and meet legal obligations. Session records have an expiry time. Blogger authorization data is retained while the connection is active or until it is no longer needed. Some content may remain on Blogger or in other third-party systems even after you disconnect Testagram.</p>
<p>You may request access, correction or deletion of Testagram-held account information by emailing <a href="mailto:testagramreels@gmail.com">testagramreels@gmail.com</a> from the Google account associated with your Testagram account. Include "Testagram privacy request" in the subject and tell us what you want removed. We may ask for reasonable verification before acting. A deletion request to Testagram does not automatically delete content stored in Blogger or information held by Google; those services must be managed separately. We will explain any information we cannot delete and why.</p>

<h2>7. Your choices</h2>
<p>You can stop using Testagram, revoke Google access through your Google Account, and contact us to request access, correction or deletion. You can disconnect Gmail sending in Testagram Settings; this deletes Testagram''s stored Gmail refresh token and saved Mail2Blogger addresses. To revoke the Google OAuth grant itself, also remove Testagram from your Google Account third-party connections/security settings. You can choose what you publish publicly and should avoid placing sensitive information in public posts or messages.</p>

<h2>8. Children</h2>
<p>Testagram is a general social platform and is not designed to collect personal information from children below the minimum age required by applicable law or by the Google services used to access it. If you believe a child has provided personal information inappropriately, contact us so we can review the request.</p>

<h2>9. International processing</h2>
<p>Our service providers may process or store information in countries other than the country where you live. Where applicable, we take reasonable steps to ensure such processing is subject to appropriate safeguards.</p>

<h2>10. Changes to this policy</h2>
<p>We may update this policy as Testagram''s features or legal requirements change. We will publish the updated version on this page and revise the effective date. Material changes may also be communicated through the service where appropriate.</p>

<h2>12. YouTube account connections and video discovery</h2>
<p>If you choose to connect a YouTube channel, Testagram uses YouTube API Services with your authorization to verify the channel you control and discover its public, embeddable uploaded videos. We store an encrypted refresh token, channel identifiers, video identifiers, canonical YouTube links and limited video metadata (such as titles, descriptions, publication dates and thumbnail URLs) so the videos can be listed as source-attributed links in Testagram. We do not download, copy, host, proxy or store YouTube audiovisual content, captions or thumbnail image files. Playback is provided by the official YouTube embedded player.</p>
<p>You can pause synchronization, exclude individual videos or disconnect YouTube at any time. Disconnecting removes the stored authorization and imported video metadata from Testagram; Google token revocation is attempted as part of disconnection. YouTube API data is refreshed or deleted within 30 calendar days, and synchronization stops when authorization is revoked or disconnected.</p>
<p>Testagram''s use of YouTube API Services is subject to the <a href="https://developers.google.com/youtube/terms/developer-policies" rel="noopener noreferrer">YouTube API Services Developer Policies</a>, <a href="https://www.youtube.com/t/terms" rel="noopener noreferrer">YouTube Terms of Service</a> and <a href="https://policies.google.com/privacy" rel="noopener noreferrer">Google Privacy Policy</a>. Embedded playback may send data directly to YouTube when the player is loaded or used.</p>

<h2>13. Contact</h2>
<p>For privacy questions or data requests, contact <a href="mailto:testagramreels@gmail.com">testagramreels@gmail.com</a>.</p>
<p class="muted">Testagram Social is an independent service and is not affiliated with, endorsed by, or operated by Google or Blogger.</p>',1) ON CONFLICT(slug) DO UPDATE SET title=excluded.title,effective_date=excluded.effective_date,version=excluded.version,content_html=excluded.content_html,published=excluded.published,updated_at=CURRENT_TIMESTAMP;
INSERT INTO legal_documents(slug,title,effective_date,version,content_html,published) VALUES('terms','Terms of Service','5 December 2026','2026-12-22.1','<p class="muted">Effective date: 5 December 2026</p>
<h1>Terms of Service</h1>
<p>These Terms of Service ("Terms") govern your access to and use of Testagram Social ("Testagram", "we", "us" or "our") at <a href="https://blueski.top/">https://blueski.top/</a>. By accessing or using Testagram, you agree to these Terms. If you do not agree, do not use the service.</p>

<h2>1. Eligibility and your account</h2>
<p>You must be legally able to agree to these Terms and meet the minimum age required by applicable law and the third-party services used to sign in. You are responsible for activity under your account, keeping access to your Google account secure, and providing accurate information. Google sign-in does not make Google the operator of Testagram.</p>

<h2>2. What Testagram provides</h2>
<p>Testagram provides a social interface for discovering and discussing community content, with features that may include profiles, follows, reactions, reposts, bookmarks, replies, direct messages, communities, questions and answers, notifications, and connections to Blogger. Features may change, be limited, or become unavailable as the service is developed.</p>

<h2>3. Blogger and third-party services</h2>
<p>Blogger is a separate Google service. Blogger remains the canonical host for posts and media published there. When you connect Blogger, you authorize Testagram to use the permissions displayed in Google''s consent screen to provide the Blogger features you request. Your use of Google and Blogger is also governed by Google''s applicable terms and policies. Testagram is independent and is not affiliated with or endorsed by Google or Blogger.</p>

<h2>4. Your content and permissions</h2>
<p>You retain any rights you have in content you submit. You grant Testagram a non-exclusive, worldwide, royalty-free permission to host, process, display, transmit and technically adapt that content only as reasonably necessary to operate, secure and improve the service and the features you choose to use. This permission ends when the content is removed from Testagram systems, subject to backups, legal obligations, other users'' interactions and copies or posts retained on third-party services such as Blogger.</p>
<p>You are responsible for ensuring that you have the rights and permissions needed to submit content, including images, video, text and links. Do not upload content that infringes another person''s rights or violates applicable law.</p>

<h2>5. Acceptable use</h2>
<p>You agree not to:</p>
<ul>
<li>Break the law, threaten or harass people, or encourage violence or exploitation.</li>
<li>Post content that is unlawful, exploitative, deceptive, abusive, or infringes intellectual-property, privacy or publicity rights.</li>
<li>Use Testagram to spam, phish, distribute malware, impersonate others, manipulate engagement, or conduct fraud.</li>
<li>Attempt to bypass authentication, access another person''s account or data, interfere with the service, or probe systems without authorization.</li>
<li>Scrape, collect or use other users'' information in ways that violate their rights or applicable law.</li>
<li>Use the service to distribute sexual exploitation material or content involving the abuse of minors.</li>
</ul>

<h2>6. Public content, messages and moderation</h2>
<p>Public posts, profiles and community contributions may be seen, copied or shared by others. Direct messages are intended for the conversation participants, but are not end-to-end encrypted; do not send passwords, financial credentials or other highly sensitive secrets. We may review reports and take reasonable action on content or accounts that violate these Terms, threaten safety, or create legal or security risks. Actions may include removing content, restricting features or suspending access.</p>

<h2>7. Reporting and account restrictions</h2>
<p>Please report suspected abuse or security issues through available in-product reporting tools or by contacting <a href="mailto:testagramreels@gmail.com">testagramreels@gmail.com</a>. We may investigate reports and preserve relevant information where reasonably necessary for safety, security or legal compliance. We may suspend or terminate access for serious or repeated violations, or where necessary to protect users or the service.</p>

<h2>8. Privacy</h2>
<p>Our <a href="/privacy/">Privacy Policy</a> explains how information is collected, used, stored and disclosed. By using Testagram, you acknowledge that policy.</p>

<h2>9. Availability and disclaimers</h2>
<p>Testagram is provided on an "as available" basis. To the extent permitted by applicable law, we do not guarantee uninterrupted access, error-free operation, the accuracy or availability of third-party content, or that every user-submitted item will be reviewed before it appears. We are not responsible for independent third-party services or content hosted outside Testagram.</p>

<h2>10. Limitation of liability</h2>
<p>To the extent permitted by applicable law, Testagram and its operators will not be liable for indirect, incidental, special, consequential or punitive losses, or loss of data, profits or goodwill arising from use of the service. Nothing in these Terms excludes liability that cannot lawfully be excluded or limited. Your statutory rights remain unaffected.</p>

<h2>11. Changes and termination</h2>
<p>We may update the service or these Terms. Updated Terms will be posted on this page with a revised effective date. We may suspend or discontinue all or part of Testagram, subject to applicable law. You may stop using Testagram at any time and may request deletion of Testagram-held account information as described in the Privacy Policy.</p>

<h2>13. YouTube-connected features</h2>
<p>If you connect a YouTube channel or view YouTube videos through Testagram, you agree that those features are also subject to the <a href="https://www.youtube.com/t/terms" rel="noopener noreferrer">YouTube Terms of Service</a> and the <a href="https://developers.google.com/youtube/terms/developer-policies" rel="noopener noreferrer">YouTube API Services Developer Policies</a>. You retain responsibility for the videos you publish and for having the rights required to make them available on YouTube. Testagram links to and embeds eligible public YouTube videos; it does not take ownership of or host copies of those videos.</p>

<h2>14. Applicable law</h2>
<p>These Terms are subject to applicable laws and mandatory consumer protections. Nothing in these Terms removes rights you may have under the laws that apply to you.</p>

<h2>15. Contact</h2>
<p>Questions about these Terms can be sent to <a href="mailto:testagramreels@gmail.com">testagramreels@gmail.com</a>.</p>
<p class="muted">Testagram Social is an independent service and is not affiliated with, endorsed by, or operated by Google or Blogger.</p>',1) ON CONFLICT(slug) DO UPDATE SET title=excluded.title,effective_date=excluded.effective_date,version=excluded.version,content_html=excluded.content_html,published=excluded.published,updated_at=CURRENT_TIMESTAMP;
INSERT INTO legal_documents(slug,title,effective_date,version,content_html,published) VALUES('blogger-media-policy','Blogger Media & Content Policy','10 December 2026','2026-12-22.1','<p class="muted">Blogger-connected media · Reviewed 10 December 2026</p>
<h1>Blogger Media & Content Policy</h1>
<p>This page explains the boundary between Testagram and Blogger when a member connects a Blogger blog or imports media from a Blogger draft. Testagram is an independent service; Blogger is operated by Google and applies its own Content Policy and enforcement decisions.</p>
<div class="notice"><strong>Core boundary:</strong> Testagram does not crawl every Blogger account, inspect every image stored across Blogger, or run a bulk deletion process for images labelled or suspected to contain nudity. We do not own or administer Blogger, and a member''s connection to Testagram does not give us authority over unrelated Blogger accounts or all content in Google''s systems.</div>

<h2>1. Blogger is the policy and hosting authority</h2>
<p>Media uploaded through Blogger''s own editor is received and hosted by Blogger. Blogger decides whether content is permitted under its current policies and may apply warnings, restrict access, unpublish or remove content, or take action against an account. Testagram does not override those decisions, disable Blogger warnings, or promise that Google will retain or remove a particular item.</p>
<p>Testagram uses the documented Blogger API for supported post and draft operations. When a member asks Testagram to synchronize a saved draft, Testagram reads that specific post from a blog the member has connected and checks the referenced media for technical validity before registering the reference. This is an import/registration step, not a scan of the whole Blogger account and not a pre-upload content scanner.</p>

<h2>2. Adult content and nudity</h2>
<p>Blogger''s published policy permits some adult content, including nudity and sexual activity, subject to its rules. A blog containing adult content must be marked <strong>Adult content</strong> in Blogger settings and placed behind Blogger''s adult-content warning interstitial. The warning is a <strong>blog-level setting</strong>, not a separate Testagram toggle for each file or post. Blogger may also apply a warning itself.</p>
<p>Blogger says the warning is required for pornographic or sexually explicit content. Its Help Center says the warning is not required for non-sexual documentary nudity or nudity serving a clear educational, documentary, scientific or artistic purpose. The blog owner is responsible for checking Blogger settings and the current policy before publishing.</p>
<p>Testagram does not impose a blanket technical rejection merely because a file is classified or described as nudity/adult content when Blogger permits it. Testagram also does not promise that every adult item will be shown in every Testagram surface: display, age-appropriate experience, applicable law, user controls and Blogger''s warning state may affect presentation. Testagram will not bypass or strip Blogger''s warning interstitial.</p>
<div class="important"><strong>Shared-blog warning:</strong> Blogger''s adult warning applies at blog level. If one connected Blogger blog is shared by multiple Testagram members or used for mixed audiences, enabling that setting may affect the experience for visitors to the entire Blogger blog. Do not treat it as a per-user or per-post setting.</div>

<h2>3. Content Blogger prohibits</h2>
<ul>
<li><strong>Non-consensual intimate imagery (NCEI):</strong> do not upload, store, publish or distribute private nude, sexually explicit, or other intimate/sexual images or videos without the subject''s consent.</li>
<li><strong>Child sexual abuse and exploitation:</strong> never create, upload, request, store, share or distribute child sexual abuse material or sexualized content involving a minor. Grooming, sextortion, trafficking and sexual exploitation of children are prohibited.</li>
<li><strong>Other prohibited content:</strong> follow Blogger''s rules on illegal sexual content, harassment, exploitation, privacy, copyright, malware, scams, regulated goods, spam, violence and other restricted categories.</li>
</ul>
<p>Never send Testagram suspected child sexual abuse material as a report attachment or test sample. Use the relevant official reporting channel. If a child may be in immediate danger, contact local emergency or child-protection authorities.</p>

<h2>4. What Testagram can and cannot do</h2>
<h3>What we do</h3>
<ul>
<li>Operate the Testagram features a member intentionally uses and the specific Blogger blog they authorize and connect.</li>
<li>Check media references imported from a specific saved draft for supported Blogger URLs, media type, file signature/retrieval behavior where applicable, and ownership/authorization.</li>
<li>Provide a way to report content or a Testagram post/profile that appears to violate safety rules or another person''s rights, where in-product reporting is available.</li>
<li>Review reports within Testagram''s scope and take proportionate action on Testagram distribution or access when justified, such as restricting a Testagram post or account.</li>
<li>Direct people to Blogger''s official reporting process when the concern is content hosted on Blogger.</li>
</ul>
<h3>What we do not claim or do</h3>
<ul>
<li>We do not have blanket authority to inspect, moderate or delete every image in every Blogger account.</li>
<li>We do not search all Blogger accounts for files tagged, named or guessed to be nude.</li>
<li>We do not automatically delete media from Blogger, change another person''s blog settings, or remove Google''s warning interstitial.</li>
<li>Testagram does not claim that draft synchronization performs visual nudity detection, age estimation, consent verification or automated child-safety detection.</li>
<li>We do not treat a filename, MIME type, URL, HTML tag or automated classifier score as proof of consent, age or policy compliance.</li>
<li>We cannot guarantee removal from Blogger, caches, copies, backups, other websites or devices. A Testagram restriction does not itself delete the Blogger-hosted original.</li>
</ul>

<h2>5. Reports and removal requests</h2>
<p>If a post or media item is shown through Testagram and you believe it violates these rules, use the available Testagram report control or contact <a href="mailto:testagramreels@gmail.com">testagramreels@gmail.com</a>. Include the Testagram link, the relevant Blogger post URL if available, and a concise description. Do not attach or forward illegal sexual imagery.</p>
<p>If the original content is hosted on Blogger, report it directly to Google/Blogger using the <a href="https://support.google.com/blogger/answer/42577" rel="noopener noreferrer">Blogger report-abuse process</a> or the report link on the relevant blog. For non-consensual intimate imagery, use Google''s dedicated reporting route linked from its <a href="https://www.blogger.com/content-policy" rel="noopener noreferrer">Content Policy</a>. Blogger states that reports are reviewed and are not automatically removed; Google determines whether its policy was violated and what enforcement action is appropriate.</p>
<p>If you own or administer the connected Blogger blog, you can manage your own posts and media through Blogger. Testagram will not use your OAuth connection as permission to rummage through unrelated blogs or perform bulk deletion across your Blogger account.</p>

<h2>6. Technical media checks are not content approval</h2>
<p>A successful Testagram draft sync means only that the requested post was read and a supported media reference passed the implemented technical checks. It does not mean Blogger or Testagram has certified the content as lawful, consensual, age-appropriate, copyright-cleared or policy-compliant. Blogger-hosted media remains subject to Blogger''s rules and enforcement.</p>
<p>Testagram''s current Blogger-native flow receives media through Blogger''s editor first. The draft-sync operation happens after the upload. Therefore Testagram must not describe this flow as blocking a file before Blogger receives it.</p>

<h2>7. Policy changes and official sources</h2>
<p>This page summarizes the Blogger policy reviewed on 10 December 2026; it is not a substitute for Google''s live policy. Blogger announced an updated policy taking effect on 16 December 2026. Re-check the official sources before relying on a specific rule:</p>
<ul>
<li><a href="https://www.blogger.com/content-policy" rel="noopener noreferrer">Blogger Content Policy (current)</a></li>
<li><a href="https://draft.blogger.com/content-policy?hl=en&version=upcoming" rel="noopener noreferrer">Blogger Content Policy (announced update)</a></li>
<li><a href="https://support.google.com/blogger/answer/42673" rel="noopener noreferrer">Blogger Help: adult-content warnings and blog access</a></li>
<li><a href="https://support.google.com/blogger/answer/41641" rel="noopener noreferrer">Blogger Help: add images and videos</a></li>
</ul>
<p class="muted">Testagram is independent and is not affiliated with, endorsed by, or operated by Google or Blogger. This page describes product scope and community expectations; it is not legal advice and does not limit rights or duties imposed by applicable law.</p>',1) ON CONFLICT(slug) DO UPDATE SET title=excluded.title,effective_date=excluded.effective_date,version=excluded.version,content_html=excluded.content_html,published=excluded.published,updated_at=CURRENT_TIMESTAMP;
