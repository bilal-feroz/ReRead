/** The papers ReRead rests on, in the order the methods page cites them. */

export interface Work {
  authors: string;
  title: string;
  where: string;
  url: string;
}

const pubmed = (id: number) => `https://pubmed.ncbi.nlm.nih.gov/${id}/`;

export const WORKS = {
  clinvar: {
    authors: "Landrum MJ, Chitipiralla S, Brown GR, et al.",
    title: "ClinVar: improvements to accessing data",
    where: "Nucleic Acids Research, 2020",
    url: pubmed(31777943),
  },
  acmg: {
    authors: "Richards S, Aziz N, Bale S, et al.",
    title: "Standards and guidelines for the interpretation of sequence variants (ACMG and AMP)",
    where: "Genetics in Medicine, 2015",
    url: pubmed(25741868),
  },
  clingen: {
    authors: "Rehm HL, Berg JS, Brooks LD, et al.",
    title: "ClinGen: the Clinical Genome Resource",
    where: "New England Journal of Medicine, 2015",
    url: pubmed(26014595),
  },
  mane: {
    authors: "Morales J, Pujar S, Loveland JE, et al.",
    title: "A joint NCBI and EMBL-EBI transcript set for clinical genomics and research",
    where: "Nature, 2022",
    url: pubmed(35388217),
  },
  decay: {
    authors: "Nagy E, Maquat LE",
    title: "A rule for termination-codon position within intron-containing genes",
    where: "Trends in Biochemical Sciences, 1998",
    url: pubmed(9644970),
  },
  volumes: {
    authors: "Zamyatnin AA",
    title: "Protein volume in solution",
    where: "Progress in Biophysics and Molecular Biology, 1972",
    url: pubmed(4566650),
  },
  ensembl: {
    authors: "Dyer SC, Austine-Orimoloye O, Azov AG, et al.",
    title: "Ensembl 2025",
    where: "Nucleic Acids Research, 2025",
    url: pubmed(39656687),
  },
  vep: {
    authors: "McLaren W, Gil L, Hunt SE, et al.",
    title: "The Ensembl Variant Effect Predictor",
    where: "Genome Biology, 2016",
    url: pubmed(27268795),
  },
  alphamissense: {
    authors: "Cheng J, Novati G, Pan J, et al.",
    title: "Accurate proteome-wide missense variant effect prediction with AlphaMissense",
    where: "Science, 2023",
    url: pubmed(37733863),
  },
  cadd: {
    authors: "Rentzsch P, Schubach M, Shendure J, Kircher M",
    title: "CADD-Splice: improving genome-wide variant effect prediction using deep learning-derived splice scores",
    where: "Genome Medicine, 2021",
    url: pubmed(33618777),
  },
  calibration: {
    authors: "Pejaver V, Byrne AB, Feng BJ, et al.",
    title: "Calibration of computational tools for missense variant pathogenicity classification",
    where: "American Journal of Human Genetics, 2022",
    url: pubmed(36413997),
  },
  polyphen: {
    authors: "Adzhubei IA, Schmidt S, Peshkin L, et al.",
    title: "A method and server for predicting damaging missense mutations",
    where: "Nature Methods, 2010",
    url: pubmed(20354512),
  },
  sift: {
    authors: "Vaser R, Adusumalli S, Leng SN, et al.",
    title: "SIFT missense predictions for genomes",
    where: "Nature Protocols, 2016",
    url: pubmed(26633127),
  },
  spliceai: {
    authors: "Jaganathan K, Kyriazopoulou Panagiotopoulou S, McRae JF, et al.",
    title: "Predicting splicing from primary sequence with deep learning",
    where: "Cell, 2019",
    url: pubmed(30661751),
  },
  gnomad: {
    authors: "Chen S, Francioli LC, Goodrich JK, et al.",
    title: "A genomic mutational constraint map using variation in 76,156 human genomes",
    where: "Nature, 2024",
    url: pubmed(38057664),
  },
  uniprot: {
    authors: "UniProt Consortium",
    title: "UniProt: the Universal Protein Knowledgebase in 2025",
    where: "Nucleic Acids Research, 2025",
    url: pubmed(39552041),
  },
  alignment: {
    authors: "Smith TF, Waterman MS",
    title: "Identification of common molecular subsequences",
    where: "Journal of Molecular Biology, 1981",
    url: pubmed(7265238),
  },
  hgvs: {
    authors: "den Dunnen JT, Dalgleish R, Maglott DR, et al.",
    title: "HGVS recommendations for the description of sequence variants: 2016 update",
    where: "Human Mutation, 2016",
    url: pubmed(26931183),
  },
  genomes: {
    authors: "1000 Genomes Project Consortium",
    title: "A global reference for human genetic variation",
    where: "Nature, 2015",
    url: pubmed(26432245),
  },
  helix: {
    authors: "Arnott S, Hukins DWL",
    title: "Optimised parameters for A-DNA and B-DNA",
    where: "Biochemical and Biophysical Research Communications, 1972",
    url: pubmed(5040245),
  },
  mersch: {
    authors: "Mersch J, Brown N, Pirzadeh-Miller S, et al.",
    title: "Prevalence of variant reclassification following hereditary cancer genetic testing",
    where: "JAMA, 2018",
    url: pubmed(30264118),
  },
  recontact: {
    authors: "David KL, Best RG, Brenman LM, et al.",
    title: "Patient re-contact after revision of genomic test results: points to consider (ACMG)",
    where: "Genetics in Medicine, 2019",
    url: pubmed(30578420),
  },
  reevaluation: {
    authors: "Deignan JL, Chung WK, Kearney HM, et al.",
    title: "Points to consider in the reevaluation and reanalysis of genomic test results (ACMG)",
    where: "Genetics in Medicine, 2019",
    url: pubmed(31015575),
  },
  refseq: {
    authors: "Goldfarb T, Kodali VK, Pujar S, et al.",
    title: "NCBI RefSeq: reference sequence standards through 25 years of curation and annotation",
    where: "Nucleic Acids Research, 2025",
    url: pubmed(39526381),
  },
} satisfies Record<string, Work>;

export type WorkId = keyof typeof WORKS;
