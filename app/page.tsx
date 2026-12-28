import type { ReactNode } from "react";
import { Fridge } from "@/components/Fridge";
import { ALBUM, LOGOS, PHOTOS } from "@/content/photos";
import { Icon } from "@/components/Icon";
import {
  type Article,
  type ChapterId,
  CONTACT_NOTE,
  ELSEWHERE,
  EMAIL,
  INTRO,
  MIXES,
  OUTSIDE,
  PATH,
  PROJECTS,
  READING,
  SITE,
  SPOTIFY,
  STARTUPS_ADVISED,
  WORK,
  WRITING,
} from "@/content/site";

// The whole site as a plain document. With JavaScript and WebGL, the fridge is drawn over it and this stays for
// screen readers, keyboards and search engines.
export default function Page() {
  return (
    <>
      <Fridge />
      <main>
        <Section id="start" title={SITE.name} top>
          <p>{INTRO.body}</p>
        </Section>
        <Section id="background" title={PATH.title}>
          <p>
            in order: {PATH.dropped.join(", ")}, then {PATH.finished}.
          </p>
          <p>also:</p>
          <ul>
            {PATH.also.map(({ text, href, icon }) => (
              <li key={text}>
                {href ? (
                  <a href={href}>
                    {text} {icon && <Icon name={icon} />}
                  </a>
                ) : (
                  text
                )}
              </li>
            ))}
          </ul>
        </Section>
        <Section id="work" title="work">
          <ul className="jobs">
            {WORK.map((job) => (
              <li key={job.company}>
                <img src={LOGOS[job.logo].src} width={LOGOS[job.logo].width} height={LOGOS[job.logo].height} alt="" />
                <div>
                  <h3>
                    {job.company} {job.when && <small>{job.when}</small>}
                  </h3>
                  {job.roles.map((role) => (
                    <p key={role.lines[0]}>
                      {role.lines.join(" ")} {role.when && <small>{role.when}</small>}
                    </p>
                  ))}
                  <details open>
                    <summary data-job={job.company}>more on {job.company}</summary>
                    <ul>
                      {job.details.map((detail) => (
                        <li key={detail}>{detail}</li>
                      ))}
                    </ul>
                    {job.links && (
                      <p className="links">
                        {job.links.map((link) => (
                          <a
                            key={link.href}
                            href={link.href}
                            data-job={job.company}
                            aria-label={`${link.label} on ${job.company}`}
                          >
                            {link.label}
                          </a>
                        ))}
                      </p>
                    )}
                  </details>
                </div>
              </li>
            ))}
          </ul>
          <p>startups advised: {STARTUPS_ADVISED}</p>
        </Section>
        <Section id="projects" title="projects">
          {PROJECTS.map((project) => (
            <div key={project.name}>
              <h3>
                {project.name} <small>{project.year}</small>
              </h3>
              <p>{project.body}</p>
              <p className="links">
                {project.links.map((link) => (
                  <a key={link.href} href={link.href} aria-label={`${project.name}: ${link.label}`}>
                    {link.label}
                  </a>
                ))}
              </p>
            </div>
          ))}
        </Section>
        <Section id="reading" title="reading">
          <Articles items={READING} />
          <h2>writing</h2>
          <Articles items={WRITING} />
        </Section>
        <Section id="outside-work" title="outside work">
          <ul>
            {OUTSIDE.map(({ label, href }) => (
              <li key={label}>{href ? <a href={href}>{label}</a> : label}</li>
            ))}
          </ul>
        </Section>
        <Section id="contact" title="contact">
          <p>
            <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
          </p>
          <p>{CONTACT_NOTE}</p>
          <p className="links">
            {ELSEWHERE.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
          </p>
        </Section>
        <Section id="room" title="room" />
        <Section id="mixes" title="mixes">
          <ul>
            {MIXES.map((mix) => (
              <li key={mix.href}>
                <a href={mix.href}>{mix.name}</a> <small>{mix.detail}</small>
              </li>
            ))}
          </ul>
          <p>
            <a href={SPOTIFY}>everything on spotify</a>
          </p>
        </Section>
      </main>
    </>
  );
}

function Section({ id, title, top, children }: { id: ChapterId; title: string; top?: boolean; children?: ReactNode }) {
  const Heading = top ? "h1" : "h2";
  return (
    <section id={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
      <Heading id={`${id}-title`}>{title}</Heading>
      {children}
      {ALBUM[id] && (
        <div className="album">
          {ALBUM[id].map((name) => {
            const { src, alt } = PHOTOS[name];
            return <img key={name} src={src.src} width={src.width} height={src.height} alt={alt} loading="lazy" />;
          })}
        </div>
      )}
    </section>
  );
}

function Articles({ items }: { items: Article[] }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item.href}>
          <a href={item.href}>{item.title}</a> <small>{item.source}</small>
        </li>
      ))}
    </ul>
  );
}
