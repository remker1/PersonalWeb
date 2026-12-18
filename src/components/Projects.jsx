/* Copyright (c) 2026 Sihan Liu / remker1. All rights reserved. */
import { motion } from "motion/react";
import { useLanguage } from "../contexts/LanguageContext";
import { useProjectsContent } from "../hooks/useContent";
import { useTranslatedItems } from "../hooks/useTranslatedItems";

const PROJ_FIELDS = ["title", "description"];

// Pick the repo provider from the link so the right icon shows.
// github.com -> GitHub; gitlab.com or a self-hosted "git.*" host -> GitLab.
function repoProvider(url) {
  if (typeof url !== "string") return "github";
  if (/github\.com/i.test(url)) return "github";
  if (/gitlab|\/\/git\./i.test(url)) return "gitlab";
  return "github";
}

const REPO_ICON_PATH = {
  github:
    "M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z",
  gitlab:
    "M23.6 9.59l-.03-.08-3.24-8.46a.84.84 0 00-.33-.4.86.86 0 00-.99.05.86.86 0 00-.28.44L16.56 6H7.44L5.27 1.14a.84.84 0 00-.28-.44.86.86 0 00-.99-.05.85.85 0 00-.33.4L.43 9.51l-.04.08a6.02 6.02 0 002 6.95l.01.01.03.02 4.95 3.71 2.45 1.85 1.49 1.13a.99.99 0 001.2 0l1.49-1.13 2.45-1.85 4.98-3.73.01-.01a6.02 6.02 0 002-6.95z",
};

export default function Projects() {
  const { t, lang } = useLanguage();
  const { items } = useProjectsContent();
  const displayItems = useTranslatedItems(items, lang, PROJ_FIELDS);

  return (
    <section id="projects" className="py-24 px-6">
      <div className="max-w-4xl mx-auto">
        <motion.h2
          className="text-3xl font-bold text-text-primary mb-2"
          initial={{ opacity: 0, x: -30 }}
          whileInView={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5 }}
          viewport={{ once: true, margin: "-100px" }}
        >
          {t.projects.heading}
        </motion.h2>
        <motion.div
          className="w-12 h-0.5 bg-accent mb-10"
          initial={{ scaleX: 0, originX: 0 }}
          whileInView={{ scaleX: 1 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          viewport={{ once: true, margin: "-100px" }}
        />

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {displayItems.map((project, i) => (
            <motion.div
              key={`proj-${project.title}-${project.id || i}`}
              className="bg-glass-surface backdrop-blur-md border border-border rounded-lg p-6 group"
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: i * 0.15 }}
              viewport={{ once: true, margin: "-50px" }}
              whileHover={{ y: -8, borderColor: "var(--color-text-muted)" }}
            >
              {/* Folder icon */}
              <div className="flex items-center justify-between mb-4">
                <svg
                  className="w-8 h-8 text-accent"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
                  />
                </svg>
                <div className="flex items-center gap-3">
                  {(() => {
                    const provider = repoProvider(project.github);
                    return (
                      <a
                        href={project.github || "#"}
                        className="text-text-muted hover:text-text-primary transition-colors"
                        aria-label={provider === "gitlab" ? "GitLab" : "GitHub"}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                          <path d={REPO_ICON_PATH[provider]} />
                        </svg>
                      </a>
                    );
                  })()}
                  <a
                    href={project.live || "#"}
                    className="text-text-muted hover:text-text-primary transition-colors"
                    aria-label="Live demo"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                      />
                    </svg>
                  </a>
                </div>
              </div>

              <h3 className="text-lg font-semibold text-text-primary mb-2 group-hover:text-accent transition-colors">
                {project.title}
              </h3>
              <p className="text-text-secondary text-sm leading-relaxed mb-4">
                {project.description}
              </p>
              <div className="flex flex-wrap gap-2">
                {(project.tags || []).map((tag) => (
                  <span
                    key={tag}
                    className="text-xs text-text-muted font-mono"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
