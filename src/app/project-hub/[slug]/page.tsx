import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { ArrowUpRight } from "@/components/icons";
import { buildHubMetadata } from "@/data/metadata";
import { projects } from "@/data/project-hub";
import { getProjectDetail } from "@/data/project-details.server";
import {
  getProjectPublicationBySlug,
  getProjectSlugs,
} from "@/data/project-publication";

import styles from "./page.module.css";

type ProjectPageProps = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return getProjectSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: ProjectPageProps): Promise<Metadata> {
  const { slug } = await params;
  const record = getProjectPublicationBySlug(slug);
  const project = record
    ? projects.find((item) => item.id === record.id)
    : undefined;

  /* Draft/unknown: không trả metadata chứa tên hay slug dự án. */
  if (
    !record ||
    record.publication !== "published" ||
    !project ||
    !getProjectDetail(record.id)
  ) {
    notFound();
  }

  return buildHubMetadata({
    title: `${project.name} — Dự án INNTECH`,
    description: project.description,
    path: `/project-hub/${record.slug}`,
  });
}

export default async function ProjectDetailPage({ params }: ProjectPageProps) {
  const { slug } = await params;
  const record = getProjectPublicationBySlug(slug);

  /* Kiểm tra publication trước khi render bất kỳ nội dung nào. */
  if (!record || record.publication !== "published") notFound();

  const project = projects.find((item) => item.id === record.id);
  const detail = getProjectDetail(record.id);
  if (!project || !detail) notFound();

  return (
    <main id="main" className={styles.page}>
      <div className={styles.container}>
        <Link href="/project-hub" className={styles.back}>
          <span aria-hidden="true">←</span>
          Project Hub
        </Link>

        <header className={styles.hero}>
          <div
            className={styles.art}
            style={{ background: project.gradient }}
            aria-hidden="true"
          >
            <span className={styles.monogram}>{project.monogram}</span>
          </div>
          <div className={styles.heroBody}>
            <span className={styles.tag}>{project.tag}</span>
            <h1 className={styles.title}>{project.name}</h1>
            <p className={styles.field}>{project.field}</p>
            <p className={styles.description}>{project.description}</p>
          </div>
        </header>

        <div className={styles.facts}>
          <section className={styles.fact}>
            <h2 className={styles.factLabel}>Bối cảnh</h2>
            <p>{detail.context}</p>
          </section>
          <section className={styles.fact}>
            <h2 className={styles.factLabel}>Vai trò của CLB</h2>
            <p>{detail.role}</p>
          </section>
          <section className={styles.fact}>
            <h2 className={styles.factLabel}>Kết quả</h2>
            <p>{detail.result}</p>
          </section>
        </div>

        <section className={styles.sources} aria-labelledby="nguon">
          <h2 id="nguon" className={styles.factLabel}>
            Nguồn tham khảo
          </h2>
          <ul>
            {detail.sources.map((source) => (
              <li key={source.url}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {source.label}
                  <ArrowUpRight aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </section>

        <div className={styles.cta}>
          <p>Muốn đồng hành hoặc đặt vấn đề cùng dự án?</p>
          <Link href="/business-connect" className={styles.ctaLink}>
            Kết nối doanh nghiệp
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </main>
  );
}
