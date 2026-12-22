/**
 * What the genes that come with the app are known for, in everyday words.
 *
 * Checked on 22 December 2026 against ClinGen's list of genes and diseases
 * (definitive or strong links only), and against MedlinePlus Genetics for the
 * eight genes that have no such entry there: APOE, CACNA1S, GALT, HOXB13,
 * SERPINA1, SMAD3, TSC1 and TSC2. It names the best-known disease, not all of
 * them, and it says nothing about any single change in the gene.
 */
const KNOWN_FOR: Readonly<Record<string, readonly string[]>> = {
  "breast and ovarian cancer": ["BRCA1", "BRCA2"],
  "breast cancer": ["ATM", "BARD1", "CHEK2", "PALB2"],
  "ovarian cancer": ["BRIP1", "RAD51C", "RAD51D"],
  "stomach and breast cancer": ["CDH1", "CTNNA1"],
  "bowel cancer and other cancers of Lynch syndrome": ["EPCAM", "MLH1", "MSH2", "MSH6", "PMS2"],
  "bowel polyps and bowel cancer": ["APC", "BMPR1A", "MUTYH", "POLD1", "POLE", "SMAD4", "STK11"],
  "many kinds of cancer, often at a young age": ["TP53"],
  "cancers of the skin, eye and kidney": ["BAP1"],
  "skin cancer": ["CDK4", "CDKN2A"],
  "prostate cancer": ["HOXB13"],
  "cancer of the eye in children": ["RB1"],
  "kidney cancer in children": ["WT1"],
  "tumours of the kidney": ["FH", "FLCN", "VHL"],
  "tumours of hormone glands": ["MAX", "MEN1", "RET", "SDHA", "SDHAF2", "SDHB", "SDHC", "SDHD", "TMEM127"],
  "breast, thyroid and other tumours": ["PTEN"],
  "tumours along the nerves": ["NF1", "NF2"],
  "growths in the brain, skin and kidneys": ["TSC1", "TSC2"],
  "disease of the heart muscle": [
    "ACTC1", "BAG3", "DES", "DSC2", "DSG2", "DSP", "FLNC", "LMNA", "MYBPC3", "MYH7", "MYL2", "MYL3", "PKP2", "PLN", "PRKAG2",
    "RBM20", "TMEM43", "TNNC1", "TNNI3", "TNNT2", "TPM1", "TTN",
  ],
  "dangerous heart rhythms": ["CALM1", "CALM2", "CALM3", "CASQ2", "KCNH2", "KCNQ1", "RYR2", "SCN5A", "TRDN"],
  "weak spots in the main artery": ["ACTA2", "MYH11", "SMAD3", "TGFBR1", "TGFBR2"],
  "Marfan syndrome": ["FBN1"],
  "high cholesterol": ["APOB", "LDLR", "PCSK9"],
  "cholesterol and Alzheimer's risk": ["APOE"],
  "fragile blood vessels that bleed": ["ACVRL1", "ENG"],
  "blood clots": ["F2", "F5"],
  haemophilia: ["F8", "F9"],
  "sickle cell disease and thalassaemia": ["HBB"],
  "too much iron in the body": ["HFE"],
  "anaemia set off by some foods and medicines": ["G6PD"],
  "cystic fibrosis": ["CFTR"],
  "lung and liver disease": ["SERPINA1"],
  "cysts in the kidneys": ["PKD1", "PKD2", "PKHD1"],
  "kidney disease and hearing loss": ["COL4A5"],
  "inherited diabetes": ["GCK", "HNF1A", "HNF1B", "HNF4A"],
  "muscular dystrophy": ["DMD"],
  "a dangerous reaction to anaesthetics": ["CACNA1S", "RYR1"],
  "epilepsy that starts in childhood": ["CDKL5", "KCNQ2", "SCN1A", "SCN2A", "SLC2A1", "STXBP1"],
  "Rett syndrome": ["MECP2"],
  "fragile X syndrome": ["FMR1"],
  "Noonan syndrome and similar conditions": ["BRAF", "KRAS", "PTPN11", "RAF1", "SOS1"],
  "brittle bones": ["COL1A1", "COL1A2"],
  "conditions of bone, joints and eyes": ["COL2A1"],
  "Ehlers-Danlos syndrome": ["COL3A1", "COL5A1"],
  "hearing loss": ["GJB2", "SLC26A4"],
  "hearing and sight loss": ["MYO7A", "USH2A"],
  "loss of sight": ["ABCA4", "RHO", "RPE65"],
  albinism: ["TYR"],
  "nerve and heart damage by a misfolded protein": ["TTR"],
  "fevers that keep coming back": ["MEFV"],
  "weak immunity and cancer": ["NBN"],
  "rare conditions of the body's chemistry": [
    "ABCD1", "ACADM", "ALDOB", "ASPA", "ATP7B", "BCKDHA", "BTD", "CYP27A1", "GAA", "GALT", "GLA", "HEXA", "IDUA", "MTHFR", "NPC1",
    "OTC", "PAH", "SMPD1",
  ],
};

const BY_GENE = new Map(Object.entries(KNOWN_FOR).flatMap(([disease, genes]) => genes.map((gene) => [gene, disease] as const)));

/** "breast and ovarian cancer" for BRCA1, or null for a gene that is not on the list. */
export function knownFor(gene: string | null | undefined): string | null {
  return (gene && BY_GENE.get(gene)) || null;
}

export const DESCRIBED: readonly string[] = [...BY_GENE.keys()];
