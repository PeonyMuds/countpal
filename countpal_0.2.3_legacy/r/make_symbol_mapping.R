# =====================================================================
# make_symbol_mapping.R
# 生成 countpal 网页“Ensembl Gene ID → Gene Symbol”模块要读取的映射文件。
# 默认生成【人 + 小鼠】两个物种，每个物种各两份（来源 1 / 来源 2）：
#   人（ENSG…）：
#     mapping_biomart.tsv       —— 来源 1：Ensembl BioMart（biomaRt）
#                                   hsapiens_gene_ensembl → hgnc_symbol
#     mapping_orgdb.tsv         —— 来源 2：org.Hs.eg.db（ENSEMBL → SYMBOL）
#   小鼠（ENSMUSG…）：
#     mapping_biomart_mouse.tsv —— 来源 1：mmusculus_gene_ensembl → mgi_symbol
#     mapping_orgdb_mouse.tsv   —— 来源 2：org.Mm.eg.db（ENSEMBL → SYMBOL）
#
# 两种来源都导出成同一种简单的文本格式（方便网页直接 fetch、可 diff、不依赖 R 运行环境）：
#   两列 TSV，首行为表头：
#     ensembl_gene_id<TAB>symbol
#     ENSG00000141510<TAB>TP53
#     ENSMUSG00000024434<TAB>Trp53
#   —— 同一 ENSG/ENSMUSG 对应多个 Symbol 时用 “/” 合并（例如 MIR1-1HG/MIR1）。
#   —— 版本号会被去掉（ENSG00000141510.13 → ENSG00000141510），与网页端归一化规则一致。
#
# 使用方法：
#   1) 先安装依赖（若没装过）：
#        install.packages("BiocManager")
#        BiocManager::install(c("biomaRt", "AnnotationDbi",
#                               "org.Hs.eg.db", "org.Mm.eg.db"))   # 只做人可去掉 org.Mm.eg.db
#      —— 若打算用下方 gtf_files（本地 GTF）或 orgdb 做完全离线生成，可不装 biomaRt。
#   2) 在 RStudio 里打开本脚本点击 Source（或在 R 控制台运行）。
#   3) 产物会写到【网页目录的 maps/ 子文件夹】= tools/countpal/maps/
#      （tools/countpal 是 index.html 所在目录，maps/ 也是网页读取映射文件的位置）。
#   4) 用 http://localhost（或 CodeBuddy 内置预览）打开 countpal 页面：
#      载入人（ENSG…）表格 → 读取 maps/mapping_biomart.tsv / maps/mapping_orgdb.tsv；
#      载入小鼠（ENSMUSG…）表格 → 自动改用 maps/mapping_biomart_mouse.tsv / maps/mapping_orgdb_mouse.tsv；
#      网页顶部也可手动指定物种。
#
# BioMart 联网策略（来源 1）：官网 → useast → asia 镜像依次尝试；
#   全部在线失败后，依次尝试：① 本地备份的 Mart（biomart_alt_rdata，需含
#   对应物种的 biomaRt 对象，见 r/ 目录下 biomart_*.RData）；② 本地 GTF/GFF3
#   （gtf_files，完全离线、最可靠——BioMart 被限流/网关故障时用它最省事）。
#   仍失败只会跳过该物种的来源 1，不影响来源 2（org.*.eg.db，完全离线）。
#
# 想加别的物种：在下面 species 表里照抄一行（改 dataset / symbol 列 / orgdb 包 / 文件名后缀）。
# =====================================================================

# 网页目录 = 本脚本所在目录（r/）的上一级，即 index.html 所在目录（tools/countpal）。
# 命令行运行（无 rstudioapi）时退化为当前工作目录，请先把工作目录切到 tools/countpal。
out_dir <- tryCatch({
  if (requireNamespace("rstudioapi", quietly = TRUE)) {
    p <- rstudioapi::getSourceEditorContext()$path
    if (nzchar(p)) dirname(dirname(p)) else getwd()
  } else getwd()
}, error = function(e) getwd())
cat("网页目录：", out_dir, "\n")

# 映射 TSV 统一输出到网页目录的 maps/ 子文件夹（网页端按 maps/xxx.tsv 读取）
out_tsv <- file.path(out_dir, "maps")
dir.create(out_tsv, showWarnings = FALSE, recursive = TRUE)

# ---------------- 物种配置（想加新物种就在此追加一行） ----------------
species <- list(
  human = list(label          = "人（human）",
               biomart_ds     = "hsapiens_gene_ensembl",   # Ensembl 数据集
               biomart_symbol = "hgnc_symbol",             # biomaRt 属性列名
               orgdb_pkg      = "org.Hs.eg.db",            # 对应 Bioconductor 注释包
               suffix         = ""),                       # 文件名后缀 → mapping_biomart.tsv / mapping_orgdb.tsv
  mouse = list(label          = "小鼠（mouse）",
               biomart_ds     = "mmusculus_gene_ensembl",
               biomart_symbol = "mgi_symbol",
               orgdb_pkg      = "org.Mm.eg.db",
               suffix         = "_mouse")                  # → mapping_biomart_mouse.tsv / mapping_orgdb_mouse.tsv
)

# 本地备份的 Mart（按物种 key = 上面的列表名；NULL = 该物种不用备份）
biomart_alt_rdata <- list(
  # 路径相对网页目录 out_dir：备份实际存放在 r/ 子目录
  human = "r/biomart_ensembl_hsapiens_gene_ensembl_20260901.RData",
  mouse = NULL
)

# 在线服务器依次尝试；官网会自动挑延迟低的机房，必要时可只留镜像
biomart_hosts <- c("https://www.ensembl.org",
                   "https://useast.ensembl.org",
                   "https://asia.ensembl.org")

# —— 可选：本地 GTF/GFF3 路径（BioMart 连不上时的离线兜底，推荐配置）——
# 填好后，某物种的生物信息来源若在线全失败（含备份失败），会自动从该 GTF
# 提取 gene_id → gene_name，生成与网页完全兼容的 mapping_biomart*.tsv。
# 支持 .gtf / .gff3 及其 .gz 压缩版；留空字符串 "" 表示不启用该兜底。
gtf_files <- list(
  human = "W:/2022 Stem Cells/6 Bioinformatics Analysis Databases and Resources/8 biomaRt Matrix Backup/Homo_sapiens.GRCh38.116.gtf.gz",   # 例："C:/Users/SWei9/Downloads/Homo_sapiens.GRCh38.gtf.gz"
  mouse = "W:/2022 Stem Cells/6 Bioinformatics Analysis Databases and Resources/8 biomaRt Matrix Backup/Mus_musculus.GRCm39.116.gtf.gz"    # 例："C:/Users/SWei9/Downloads/Mus_musculus.GRCm39.gtf.gz"
)

# ---------- 小工具 ----------
# 把明细表折叠成每 ENSG 一行（去掉版本号；同一 ENSG 的多个 symbol 用 / 合并）
collapse_to_map <- function(df, ens_col, sym_col) {
  df <- df[!is.na(df[[ens_col]]) & df[[ens_col]] != "" &
           !is.na(df[[sym_col]]) & df[[sym_col]] != "", , drop = FALSE]
  df[[ens_col]] <- sub("\\..*$", "", df[[ens_col]])
  df[[sym_col]] <- sub("\\..*$", "", df[[sym_col]])
  df <- df[order(df[[ens_col]]), , drop = FALSE]
  parts <- split(df, df[[ens_col]])
  out <- do.call(rbind, lapply(parts, function(g) data.frame(
    ensembl_gene_id = g[[ens_col]][1],
    symbol         = paste(unique(g[[sym_col]]), collapse = "/"),
    stringsAsFactors = FALSE
  )))
  rownames(out) <- NULL
  out
}

write_map <- function(map, file) {
  write.table(map, file = file, sep = "\t", row.names = FALSE,
              col.names = TRUE, quote = FALSE, fileEncoding = "UTF-8")
  cat("  已写出：", file, "（", nrow(map), " 条）\n", sep = "")
}

# ---------- 来源 1b：本地 GTF/GFF3（完全离线） ----------
# 从 GTF/GFF3 的 gene 特征行提取 gene_id → gene_name，兼容两种属性写法：
#   GTF  （Ensembl/Gencode）：gene_id="ENSG…" gene_name="TP53"
#   GFF3（Ensembl）：         ID=gene:ENSG…  Name=TP53
# 返回与 biomaRt 明细同结构的数据框（ensembl_gene_id / symbol 两列）
extract_gene_map_gtf <- function(path) {
  if (!file.exists(path)) {
    cat("    [!] 找不到 GTF 文件：", path, "\n")
    return(NULL)
  }
  cat("  改用本地 GTF 离线提取：", path, "\n")
  con <- if (endsWith(tolower(path), ".gz")) gzfile(path, "rt") else file(path, "rt")
  on.exit(close(con))
  env <- new.env(hash = TRUE)            # gene_id -> symbol 字符向量
  repeat {
    lns <- readLines(con, n = 20000, warn = FALSE)
    if (!length(lns)) break
    for (ln in lns) {
      if (nchar(ln) == 0L || substr(ln, 1L, 1L) == "#") next
      cols <- strsplit(ln, "\t", fixed = TRUE)[[1]]
      if (length(cols) < 9L || cols[3L] != "gene") next      # 只取 gene 特征行
      attrs <- cols[9L]
      # —— 属性区解析：优先 GTF 引号写法，否则试 GFF3 的 ID=gene:… 写法 ——
      gid <- sym <- NA_character_
      m <- regexpr('gene_id\\s+"([^"]+)"', attrs, perl = TRUE)
      if (m[1] != -1L) {
        gid <- sub('gene_id\\s+"([^"]+)"', "\\1", regmatches(attrs, m))
        m <- regexpr('gene_name\\s+"([^"]+)"', attrs, perl = TRUE)
        if (m[1] != -1L) sym <- sub('gene_name\\s+"([^"]+)"', "\\1", regmatches(attrs, m))
      } else {
        m <- regexpr('ID=gene:([^;]+)', attrs, perl = TRUE)
        if (m[1] != -1L) {
          gid <- sub('ID=gene:([^;]+)', "\\1", regmatches(attrs, m))
          m <- regexpr('Name=([^;]+)', attrs, perl = TRUE)
          if (m[1] != -1L) sym <- sub('Name=([^;]+)', "\\1", regmatches(attrs, m))
        }
      }
      if (is.na(gid) || is.na(sym)) next
      gid <- sub("\\..*$", "", gid)                          # 去版本号，与网页端一致
      if (!nzchar(gid) || !nzchar(sym)) next
      old <- env[[gid]]
      if (is.null(old)) env[[gid]] <- sym
      else if (!(sym %in% old)) env[[gid]] <- c(old, sym)    # 多 symbol 用 / 合并
    }
  }
  ids <- ls(env)
  if (!length(ids)) {
    cat("    [!] 该 GTF 中未解析出 gene_id / gene_name，请确认注释文件格式\n")
    return(NULL)
  }
  out <- do.call(rbind, lapply(ids, function(gid) data.frame(
    ensembl_gene_id = gid,
    symbol          = paste(unique(env[[gid]]), collapse = "/"),
    stringsAsFactors = FALSE
  )))
  rownames(out) <- NULL
  out <- out[order(out$ensembl_gene_id), ]
  cat("  提取到 ", nrow(out), " 个基因。\n", sep = "")
  out
}

# ---------- 来源 1：BioMart（一个物种） ----------
# 依次尝试在线服务器；全失败则尝试该物种本地备份的 Mart；全部失败返回 NULL
fetch_biomart <- function(sk, sp) {
  ds <- sp$biomart_ds
  sym <- sp$biomart_symbol
  alt <- biomart_alt_rdata[[sk]]
  for (host in biomart_hosts) {
    cat("  连接 Ensembl BioMart（", ds, "）@ ", host, " …\n", sep = "")
    bm <- tryCatch({
      suppressPackageStartupMessages(library(biomaRt))
      mart <- biomaRt::useMart("ensembl", dataset = ds, host = host)
      biomaRt::getBM(attributes = c("ensembl_gene_id", sym), mart = mart)
    }, error = function(e) {
      cat("    [!] ", host, " 失败：", conditionMessage(e), "\n", sep = "")
      Sys.sleep(5)   # 稍等再换镜像，避免继续触发限流/网关错误
      NULL
    })
    if (!is.null(bm)) { cat("  取得 ", nrow(bm), " 行。\n", sep = ""); return(bm) }
  }
  # —— 本地备份回退（备份里的 Mart 对象需与当前物种数据集一致）——
  if (!is.null(alt) && nzchar(alt)) {
    alt_path <- file.path(out_dir, alt)
    if (!file.exists(alt_path)) {
      cat("  （未找到本地备份 ", alt_path, "，跳过回退）\n", sep = "")
    } else {
      cat("  在线全部失败，尝试本地备份：", alt_path, "…\n", sep = "")
      bm <- tryCatch({
        e <- new.env()
        load(alt_path, envir = e)            # 独立环境加载，避免覆盖本脚本已有对象
        mname <- NULL
        for (nm in ls(e)) {
          obj <- get(nm, envir = e)
          if (inherits(obj, "Mart") && identical(obj@dataset, ds)) { mname <- nm; break }
        }
        if (is.null(mname)) stop("备份中无匹配该物种（", ds, "）的 Mart 对象")
        mart <- get(mname, envir = e)
        cat("  使用备份连接：", mart@host, "\n", sep = "")
        biomaRt::getBM(attributes = c("ensembl_gene_id", sym), mart = mart)
      }, error = function(e) {
        cat("    [!] 本地备份不可用：", conditionMessage(e), "\n", sep = "")
        NULL
      })
      if (!is.null(bm)) { cat("  取得 ", nrow(bm), " 行。\n", sep = ""); return(bm) }
    }
  }
  NULL
}

# ---------- 来源 2：org.*.eg.db（一个物种，完全离线） ----------
write_orgdb_map <- function(sp) {
  tryCatch({
    suppressPackageStartupMessages(library(sp$orgdb_pkg, character.only = TRUE))
    odb <- get(sp$orgdb_pkg, envir = asNamespace(sp$orgdb_pkg))
    cat("  查询 ", sp$orgdb_pkg, "（ENSEMBL → SYMBOL）…\n", sep = "")
    anno <- AnnotationDbi::select(
      odb,
      keys   = keys(odb, keytype = "ENSEMBL"),
      columns = "SYMBOL",
      keytype = "ENSEMBL"
    )
    write_map(collapse_to_map(anno, "ENSEMBL", "SYMBOL"),
              file.path(out_tsv, paste0("mapping_orgdb", sp$suffix, ".tsv")))
  }, error = function(e) {
    cat("  [!] ", sp$orgdb_pkg, " 失败：", conditionMessage(e), "\n", sep = "")
    cat("    安装：BiocManager::install('", sp$orgdb_pkg, "')\n", sep = "")
  })
}

# ================= 按物种逐个生成 =================
for (sk in names(species)) {
  sp <- species[[sk]]
  cat("\n================ ", sk, "（", sp$label, "） ================\n", sep = "")

  cat("\n[来源 1/2] Ensembl BioMart …\n")
  bm <- fetch_biomart(sk, sp)
  if (is.null(bm)) {
    # —— 兜底：优先本地 GTF/GFF3（完全离线），失败才跳过 ——
    gtf_path <- if (!is.null(gtf_files[[sk]])) gtf_files[[sk]] else ""
    if (nzchar(gtf_path)) {
      gtf_map <- extract_gene_map_gtf(gtf_path)
      if (!is.null(gtf_map)) {
        write_map(gtf_map, file.path(out_tsv, paste0("mapping_biomart", sp$suffix, ".tsv")))
      } else {
        cat("[!] ", sp$label, " BioMart 在线失败且 GTF 兜底不可用，mapping_biomart",
            sp$suffix, ".tsv 未生成。\n", sep = "")
      }
    } else {
      cat("[!] ", sp$label, " biomaRt 全部失败，mapping_biomart", sp$suffix,
          ".tsv 未生成。\n", sep = "")
      cat("    └ 想完全离线生成它：在脚本上方 gtf_files 填入该物种的本地 GTF/GFF3 路径后重跑；\n")
      cat("      或暂时只用来源 2 的 orgdb 文件（纯离线，不依赖 Ensembl 服务器）。\n")
    }
  } else {
    write_map(collapse_to_map(bm, "ensembl_gene_id", sp$biomart_symbol),
              file.path(out_tsv, paste0("mapping_biomart", sp$suffix, ".tsv")))
  }

  cat("\n[来源 2/2] ", sp$orgdb_pkg, " …\n", sep = "")
  write_orgdb_map(sp)
}

cat("\n完成。生成文件（位于网页目录的 maps/ 子文件夹，网页按 maps/xxx.tsv 读取）：\n")
cat("  人（ENSG…）：    maps/mapping_biomart.tsv / maps/mapping_orgdb.tsv\n")
cat("  小鼠（ENSMUSG…）：maps/mapping_biomart_mouse.tsv / maps/mapping_orgdb_mouse.tsv\n")
cat("网页会按行名前缀自动选用，也可在“Ensembl → Gene Symbol”模块顶部下拉框手动指定。\n")
cat("提示：页面须以 http(s)://localhost 方式打开才能读取这些文件（file:// 双击打开读不到）。\n")


options(timeout = 600)                       # 默认只有 60 秒，下载 83MB 大包必被掐断
options(BioC_mirror = "https://mirrors.tuna.tsinghua.edu.cn/bioconductor")
options(repos = c(CRAN = "https://mirrors.tuna.tsinghua.edu.cn/CRAN"))
BiocManager::install("org.Mm.eg.db", update = FALSE, ask = FALSE)
