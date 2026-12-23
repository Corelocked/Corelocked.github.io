import React, { useState, useEffect, useRef } from 'react';
import './About.css';
import '../components/Animations.css';
import about from '../assets/images/Hero-512.png';
import useScrollReveal from '../hooks/useScrollReveal';
import blogsharkFeaturedVideoWebm from '../assets/images/blogshark-featured.webm';
import inabelAwardsPreview from '../assets/images/inabel-awards-2026-innsight.jpg';
import { WORK_ENTRIES, EDUCATION_ENTRIES, CURRENT_STACK } from '../data/about';

export { WORK_ENTRIES, EDUCATION_ENTRIES, CURRENT_STACK };

const FEATURED_PREVIEWS = {
  blogshark: {
    kind: 'video',
    title: 'BlogShark Featured Post',
    subtitle: 'Preview of the actual featured post content',
    ariaLabel: 'BlogShark featured post',
    mediaSources: [
      { src: blogsharkFeaturedVideoWebm, type: 'video/webm' }
    ],
    mediaAlt: 'BlogShark featured post preview',
    actionHref: 'https://www.instagram.com/p/DUVf_PRDOQG/',
    actionLabel: 'Show on Instagram'
  },
  innsight: {
    kind: 'image',
    title: 'InnSight Inabel Awards Preview',
    subtitle: 'Preview of the Inabel Awards 2026: IoT Innovation entry',
    ariaLabel: 'InnSight Inabel Awards preview',
    mediaSrc: inabelAwardsPreview,
    mediaAlt: 'Inabel Awards 2026: IoT Innovation preview for InnSight',
    actionHref: '/projects/innsight/info',
    actionLabel: 'Open Project'
  }
};

const TimelineTabs = () => {
  const [activeTab, setActiveTab] = useState('work');
  const [preview, setPreview] = useState(null);
  const dialogRef = useRef(null);
  const videoRef = useRef(null);
  const entries = activeTab === 'work' ? WORK_ENTRIES : EDUCATION_ENTRIES;

  const openPreview = (entryId) => {
    setPreview(FEATURED_PREVIEWS[entryId]);
  };

  const closePreview = () => {
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.currentTime = 0;
      } catch (e) {}
    }
    setPreview(null);
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (preview && !dialog.open) dialog.showModal();
    if (!preview && dialog.open) dialog.close();
  }, [preview]);

  return (
    <div className="about-timeline-shell">
      <div className="about-timeline-tabs" role="tablist" aria-label="Experience categories">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'work'}
          className={`about-timeline-tab ${activeTab === 'work' ? 'active' : ''}`}
          onClick={() => setActiveTab('work')}
        >
          Work
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'education'}
          className={`about-timeline-tab ${activeTab === 'education' ? 'active' : ''}`}
          onClick={() => setActiveTab('education')}
        >
          Education
        </button>
      </div>

      <div className="about-timeline-track">
        {entries.map((entry) => (
          <article key={entry.id} className="about-timeline-item">
            <div className="about-timeline-marker" aria-hidden="true">
              {entry.logo ? (
                <img src={entry.logo} alt={`${entry.org} logo`} />
              ) : (
                <span>{entry.badge}</span>
              )}
            </div>

            <div className="about-timeline-card">
              <header className="about-timeline-card-header">
                <div>
                  <h4 className="about-timeline-org">{entry.org}</h4>
                  <p className="about-timeline-role">{entry.role}</p>
                </div>
                <span className="about-timeline-date">{entry.date}</span>
              </header>

              <ul className="about-timeline-bullets">
                {entry.bullets.map((item, index) => (
                  <li key={`${entry.id}-${index}`}>{item}</li>
                ))}
              </ul>

              <div className="about-timeline-tags" aria-label="skills and labels">
                {entry.tags.map((tag) => {
                  const previewEntry = FEATURED_PREVIEWS[entry.id];
                  const isPreviewTag = previewEntry && ((entry.id === 'blogshark' && tag === 'Featured') || (entry.id === 'innsight' && tag === 'Inabel Awards 2026: IoT Innovation'));

                  if (isPreviewTag) {
                    return (
                      <button
                        key={`${entry.id}-${tag}`}
                        type="button"
                        className="about-timeline-tag about-timeline-tag-featured"
                        onClick={() => openPreview(entry.id)}
                        aria-expanded={preview?.ariaLabel === previewEntry.ariaLabel}
                        aria-label={`Open ${previewEntry.title}`}
                      >
                        {tag}
                      </button>
                    );
                  }

                  return (
                    <span key={`${entry.id}-${tag}`} className="about-timeline-tag">
                      {tag}
                    </span>
                  );
                })}
              </div>
            </div>
          </article>
        ))}
      </div>

      <dialog
        ref={dialogRef}
        className="about-featured-modal-backdrop"
        aria-labelledby="about-preview-title"
        onCancel={closePreview}
        onClick={(e) => {
          if (e.target === e.currentTarget) closePreview();
        }}
      >
        {preview && (
          <div className="about-featured-modal">
            <div className="about-featured-modal-header">
              <div>
                <p id="about-preview-title" className="about-featured-modal-title">{preview.title}</p>
                <p className="about-featured-modal-subtitle">{preview.subtitle}</p>
              </div>
              <button className="about-featured-close" onClick={closePreview} aria-label="Close preview">✕</button>
            </div>

            <div className="about-featured-media">
              {preview.kind === 'video' ? (
                <video
                  ref={videoRef}
                  controls
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="none"
                >
                  {preview.mediaSources.map((source) => (
                    <source key={source.type} src={source.src} type={source.type} />
                  ))}
                </video>
              ) : (
                <img src={preview.mediaSrc} alt={preview.mediaAlt} loading="lazy" decoding="async" />
              )}
            </div>

            <div className="about-featured-actions">
              <a
                href={preview.actionHref}
                target="_blank"
                rel="noopener noreferrer"
                className="about-featured-link"
              >
                {preview.actionLabel}
              </a>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
};

const About = () => {
  const [sectionRef, isVisible] = useScrollReveal({ threshold: 0.2 });
  const leftRef = useRef(null);
  const rightRef = useRef(null);

  useEffect(() => {
    const applyMatch = () => {
      if (!leftRef.current || !rightRef.current) return;
      const leftHeight = leftRef.current.offsetHeight;
      // set maxHeight on right panel to match left and allow scrolling
      rightRef.current.style.maxHeight = `${leftHeight}px`;
      rightRef.current.style.overflow = 'auto';
      rightRef.current.style.overflowX = 'hidden';
    };

    // Initial apply
    applyMatch();

    // Recompute on resize
    window.addEventListener('resize', applyMatch);
    // Also observe mutations in left panel to update when content changes
    const ro = new MutationObserver(applyMatch);
    if (leftRef.current) ro.observe(leftRef.current, { childList: true, subtree: true, characterData: true });

    return () => {
      window.removeEventListener('resize', applyMatch);
      ro.disconnect();
    };
  }, []);

  return (
    <section id="about" className="about">
      <div className="about-bg-decoration"></div>
      <div className="container">
        <div className="about-header" ref={sectionRef}>
          <span className={`section-label scroll-reveal fade-up ${isVisible ? 'visible' : ''}`}>
            Get to know me
          </span>
          <h2 className={`section-title scroll-reveal fade-up delay-100 ${isVisible ? 'visible' : ''}`}>
            About <span className="gradient-text">Me</span>
          </h2>
        </div>

        <div className="about-content-grid">
          <div ref={leftRef} className={`about-left-panel scroll-reveal fade-right delay-200 ${isVisible ? 'visible' : ''}`}>
            <div className="about-avatar">
              <div className="avatar-frame">
                <img
                  src={about}
                  alt="Cedric Joshua Palapuz profile"
                  width={160}
                  height={160}
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>

            <div className="about-intro">
              <p className="lead-text">
                I'm a Computer Science student from the Philippines and a Full-Stack Web Developer.
                I build responsive interfaces, reliable backend services, and scalable data-driven applications.
              </p>
              <p className="lead-subtext">
                I have experience designing and implementing complex systems from finance dashboards and route engines to AI-powered virtual assistants and Shopify storefronts.
                Based in the Philippines, I bring a practical and globally minded approach to building digital products.
                I work across both Firebase and Supabase depending on the product, and I'm passionate about maintainable code, practical product thinking, and solving real-world problems through technology.
              </p>
            </div>

            <div className="about-highlights">
              <div className="highlight-item">
                <span className="highlight-icon">PS</span>
                <span>Problem Solver</span>
              </div>
              <div className="highlight-item">
                <span className="highlight-icon">CT</span>
                <span>Creative Thinker</span>
              </div>
              <div className="highlight-item">
                <span className="highlight-icon">FL</span>
                <span>Fast Learner</span>
              </div>
            </div>
          </div>

          <div ref={rightRef} className={`about-right-panel scroll-reveal fade-left delay-300 ${isVisible ? 'visible' : ''}`}>
            <div className="about-timeline">
              <TimelineTabs />
            </div>
          </div>
        </div>

        {/* Current Stack Footer */}
        <div className="current-stack-footer">
          <h3 className="current-stack-title">Current Stack</h3>
          <p className="current-stack-subtitle">
            Shopify, PageFly, WordPress, Elementor, PHP, JavaScript, and Liquid for storefront and CMS development.
          </p>
          <div className="current-stack-list">
            {CURRENT_STACK.map((tech) => (
              <div
                key={tech.name}
                className="current-item"
              >
                <span className="current-icon">{tech.icon}</span>
                <span className="current-label">{tech.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default About;
