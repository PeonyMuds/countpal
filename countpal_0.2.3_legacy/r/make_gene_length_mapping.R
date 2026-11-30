# =====================================================================
# make_gene_length_mapping.R
# 生成 countpal 网页要读取的【Ensembl Gene ID → 基因长度】映射文件。
# 用途：原始计数表里没有基因长度列（无法做 TPM / FPKM）时，
#       网页可按行名（ENSG… / ENSMUSG…）查本文件，把基因长度补成一列。
#
# 默认生成【人 + 小鼠】两个物种各一份：
#   人（ENSG…）：
#     genelength.tsv        —— hsapiens_gene_ensembl 的基因长度
#   小鼠（ENSMUSG…）：
#     genelength_mouse.tsv  —— mmusculus_gene_ensembl 的基因长度
#
# 输出格式（与 make_symbol_mapping.R 的映射文件同一种简单文本格式，
#           方便网页直接 fetch、可 diff、不依赖 R 运行环境）：
#   两列 TSV，首行为表头：
#     ensembl_gene_id<TAB>gene_length
#     ENSG00000141510<TAB>2731
#     ENSMUSG00000024434<TAB>1925
#   —— 长度单位 bp，= 基因 span 长度（end_position - start_position + 1）；
#   —— 版本号会被去掉（ENSG00000141510.13 → ENSG00000141510），与网页端归一化一致；
#   —— 同一 ID 若有多行（极少见），取第一行。
#
# 基因长度定义（重要）：
#   这里给的是【基因组跨度】长度（gene span），即整个基因从最上游到最下游
#   的 genomic 区间长度，含内含子。TPM/FPKM 实践中最常用的另一种定义是
#   【外显子总长】（sum of exon lengths，可再剔除重叠）。span 长度通常比
#   外显子总长大数倍，两种定义得到的 TPM 的样本内相对大小可比性尚可，
#   但绝对值不同。如需外显子总长，请改用 GTF 兜底（见下）并自行改写，
#   或用 rtracklayer::import + reduce 自行计算。
#
# BioMart 来源策略（与 make_symbol_mapping.R 相同的回退链，但顺序上
#                   把【本地备份的 Mart】放在最前，尽量少依赖在线镜像）：
#   ① 本地备份的 Mart（biomart_alt_rdata，r/ 目录下 biomart_*.RData；
#      目前只有人的备份。注意：Mart 对象只是“连接配置”，getBM 查询时
#      仍需联网访问其中记录的 host——它不是离线数据本身）；
#   ② 在线服务器（官网 → useast → asia 镜像依次尝试）；
#   ③ 本地 GTF/GFF3（gtf_files，完全离线、最可靠——取 gene 特征行的
#      start/end 直接算长度）。
#   全部失败只跳过该物种，不影响另一物种。
#
# 使用方法：
#   1) 依赖：biomaRt（本地备份/在线路线）；GTF 路线无需任何包。
#      install.packages("BiocManager")
#      BiocManager::install("biomaRt")
#   2) 在 RStudio 里打开本脚本点击 Source（或在 R 控制台运行；
#      命令行运行请先把工作目录切到 tools/countpal）。
#   3) 产物写到【网页目录的 maps/ 子文件夹】= tools/countpal/maps/。
#   4) 网页以 http(s)://localhost 打开后即可按物种读取对应文件
#      （文件名规则与 mapping_biomart{suffix}.tsv 一致：人无后缀、小鼠 _mouse）。
#
# 想加别的物种：在下面 species 表里照抄一行（改 dataset / orgdb 无关 /
#               RData 备份 / GTF 路径 / 文件名后缀）。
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

# 长度 TSV 统一输出到网页目录的 maps/ 子文件夹
out_tsv <- file.path(out_dir, "maps")
dir.create(out_tsv, showWarnings = FALSE, recursive = TRUE)

# ---------------- 物种配置（想加新物种就在此追加一行） ----------------
species <- list(
  human = list(label      = "人（human）",
               biomart_ds = "hsapiens_gene_ensembl",   # Ensembl 数据集
               suffix     = ""),                       # 文件名后缀 → genelength.tsv
  mouse = list(label      = "小鼠（mouse）",
               biomart_ds = "mmusculus_gene_ensembl",
               suffix     = "_mouse")                  # → genelength_mouse.tsv
)

# 本地备份的 Mart（按物种 key = 上面的列表名；NULL = 该物种不用备份）。
# 注意：与 make_symbol_mapping.R 共用同一份备份文件；Mart 对象只存连接配置，
# getBM 时仍需联网到其中记录的 host。完全离线请配置 gtf_files。
biomart_alt_rdata <- list(
  human = "r/biomart_ensembl_hsapiens_gene_ensembl_20260901.RData",
  mouse = NULL            # 小鼠暂无本地备份 → 走在线，或用下方 GTF 兜底
)

# 在线服务器依次尝试；官网会自动挑延迟低的机房，必要时可只留镜像
biomart_hosts <- c("https://www.ensembl.org",
                   "https://useast.ensembl.org",
                   "https://asia.ensembl.org")

# —— 可选：本地 GTF/GFF3 路径（BioMart 全失败时的离线兜底，推荐配置）——
# 填好后，某物种的生物信息来源若全失败（备份 + 在线），会自动从该 GTF 的
# gene 特征行提取 gene_id → (end - start + 1)，生成与网页完全兼容的
# genelength{suffix}.tsv。支持 .gtf / .gff3 及其 .gz 压缩版；"" = 不启用。
gtf_files <- list(
  human = "W:/2022 Stem Cells/6 Bioinformatics Analysis Databases and Resources/8 biomaRt Matrix Backup/Homo_sapiens.GRCh38.116.gtf.gz",
  mouse = "W:/2022 Stem Cells/6 Bioinformatics Analysis Databases and Resources/8 biomaRt Matrix Backup/Mus_musculus.GRCm39.116.gtf.gz"
)

# ---------- 小工具 ----------
# 把明细表折叠成每 ENSG 一行（去版本号；gene 级属性一般一行一基因，
# 同 ID 多行时取第一行）。输入需含 ensembl_gene_id / start_position / end_position。
collapse_to_length <- function(df) {
  need <- c("ensembl_gene_id", "start_position", "end_position")
  miss <- setdiff(need, names(df))
  if (length(miss)) stop("biomaRt 返回缺少列：", paste(miss, collapse = ", "))
  df$ensembl_gene_id <- sub("\\..*$", "", df$ensembl_gene_id)   # 去版本号
  df$start_position  <- suppressWarnings(as.numeric(df$start_position))
  df$end_position    <- suppressWarnings(as.numeric(df$end_position))
  df <- df[!is.na(df$ensembl_gene_id) & df$ensembl_gene_id != "" &
           !is.na(df$start_position) & !is.na(df$end_position), , drop = FALSE]
  if (!nrow(df)) return(NULL)
  len <- as.integer(df$end_position - df$start_position + 1L)   # 基因 span 长度
  keep <- !duplicated(df$ensembl_gene_id)                       # 同 ID 取第一行
  out <- data.frame(ensembl_gene_id = df$ensembl_gene_id[keep],
                    gene_length     = len[keep],
                    stringsAsFactors = FALSE)
  out <- out[order(out$ensembl_gene_id), ]
  rownames(out) <- NULL
  out
}

write_map <- function(map, file) {
  write.table(map, file = file, sep = "\t", row.names = FALSE,
              col.names = TRUE, quote = FALSE, fileEncoding = "UTF-8")
  cat("  已写出：", file, "（", nrow(map), " 条）\n", sep = "")
}

# ---------- 来源 1：BioMart（一个物种） ----------
# ① 本地备份的 Mart（优先，按用户要求尽量用本地这一份）→ ② 在线镜像依次尝试。
# 全部失败返回 NULL。
fetch_gene_length_biomart <- function(sk, sp) {
  ds   <- sp$biomart_ds
  attrs <- c("ensembl_gene_id", "start_position", "end_position")
  get_len <- function(mart, tag) {
    cat("  查询基因长度（", ds, "）via ", tag, " …\n", sep = "")
    bm <- tryCatch({
      suppressPackageStartupMessages(library(biomaRt))
      biomaRt::getBM(attributes = attrs, mart = mart)
    }, error = function(e) {
      cat("    [!] ", tag, " 失败：", conditionMessage(e), "\n", sep = "")
      NULL
    })
    if (!is.null(bm)) cat("  取得 ", nrow(bm), " 行明细。\n", sep = "")
    bm
  }

  # ① 本地备份的 Mart（备份里的对象需与当前物种数据集一致）
  alt <- biomart_alt_rdata[[sk]]
  if (!is.null(alt) && nzchar(alt)) {
    alt_path <- file.path(out_dir, alt)
    if (!file.exists(alt_path)) {
      cat("  （未找到本地备份 ", alt_path, "，改走在线镜像）\n", sep = "")
    } else {
      cat("  优先使用本地备份的 Mart：", alt_path, "\n", sep = "")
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
        get_len(mart, "本地备份 Mart")
      }, error = function(e) {
        cat("    [!] 本地备份不可用：", conditionMessage(e), "\n", sep = "")
        NULL
      })
      len <- if (!is.null(bm)) collapse_to_length(bm) else NULL
      if (!is.null(len)) return(len)
    }
  }

  # ② 在线镜像依次尝试（全部失败 → NULL）
  for (host in biomart_hosts) {
    bm <- tryCatch({
      suppressPackageStartupMessages(library(biomaRt))
      mart <- biomaRt::useMart("ensembl", dataset = ds, host = host)
      get_len(mart, host)
    }, error = function(e) {
      cat("    [!] ", host, " 连接失败：", conditionMessage(e), "\n", sep = "")
      Sys.sleep(5)   # 稍等再换镜像，避免继续触发限流/网关错误
      NULL
    })
    len <- if (!is.null(bm)) collapse_to_length(bm) else NULL
    if (!is.null(len)) return(len)
  }
  NULL
}

# ---------- 来源 2：本地 GTF/GFF3（完全离线） ----------
# 从 gene 特征行提取 gene_id → span 长度（end - start + 1），
# 兼容两种写法：GTF（Ensembl/Gencode）与 GFF3（ID=gene:…）。
# 坐标在第 4 / 5 列，两种格式相同。返回与 collapse_to_length 同结构的数据框。
extract_gene_length_gtf <- function(path) {
  if (!file.exists(path)) {
    cat("    [!] 找不到 GTF 文件：", path, "\n")
    return(NULL)
  }
  cat("  改用本地 GTF 离线提取：", path, "\n")
  con <- if (endsWith(tolower(path), ".gz")) gzfile(path, "rt") else file(path, "rt")
  on.exit(close(con))
  env <- new.env(hash = TRUE)            # gene_id -> 长度（整数）
  repeat {
    lns <- readLines(con, n = 20000, warn = FALSE)
    if (!length(lns)) break
    for (ln in lns) {
      if (nchar(ln) == 0L || substr(ln, 1L, 1L) == "#") next
      cols <- strsplit(ln, "\t", fixed = TRUE)[[1]]
      if (length(cols) < 9L || cols[3L] != "gene") next      # 只取 gene 特征行
      attrs <- cols[9L]
      m <- regexpr('gene_id\\s+"([^"]+)"', attrs, perl = TRUE)
      if (m[1] != -1L) {
        gid <- sub('gene_id\\s+"([^"]+)"', "\\1", regmatches(attrs, m))
      } else {
        m <- regexpr('ID=gene:([^;]+)', attrs, perl = TRUE)  # GFF3
        if (m[1] == -1L) next
        gid <- sub('ID=gene:([^;]+)', "\\1", regmatches(attrs, m))
      }
      start <- suppressWarnings(as.numeric(cols[4L]))
      end   <- suppressWarnings(as.numeric(cols[5L]))
      if (is.na(gid) || is.na(start) || is.na(end)) next
      gid <- sub("\\..*$", "", gid)                          # 去版本号，与网页端一致
      if (!nzchar(gid)) next
      env[[gid]] <- as.integer(end - start + 1L)
    }
  }
  ids <- ls(env)
  if (!length(ids)) {
    cat("    [!] 该 GTF 中未解析出 gene_id / 坐标，请确认注释文件格式\n")
    return(NULL)
  }
  out <- data.frame(ensembl_gene_id = ids,
                    gene_length     = unlist(mget(ids, env), use.names = FALSE),
                    stringsAsFactors = FALSE)
  out <- out[order(out$ensembl_gene_id), ]
  rownames(out) <- NULL
  cat("  提取到 ", nrow(out), " 个基因。\n", sep = "")
  out
}

# ================= 按物种逐个生成 =================
for (sk in names(species)) {
  sp <- species[[sk]]
  cat("\n================ ", sk, "（", sp$label, "） ================\n", sep = "")
  outfile <- file.path(out_tsv, paste0("genelength", sp$suffix, ".tsv"))

  cat("\n[来源 1/2] Ensembl BioMart（本地备份优先 → 在线镜像） …\n")
  len <- fetch_gene_length_biomart(sk, sp)
  if (!is.null(len)) {
    write_map(len, outfile)
  } else {
    # —— 兜底：本地 GTF/GFF3（完全离线）——
    gtf_path <- if (!is.null(gtf_files[[sk]])) gtf_files[[sk]] else ""
    if (nzchar(gtf_path)) {
      len2 <- extract_gene_length_gtf(gtf_path)
      if (!is.null(len2)) {
        write_map(len2, outfile)
      } else {
        cat("[!] ", sp$label, " BioMart 全部失败且 GTF 兜底不可用，genelength",
            sp$suffix, ".tsv 未生成。\n", sep = "")
      }
    } else {
      cat("[!] ", sp$label, " biomaRt 全部失败，genelength", sp$suffix,
          ".tsv 未生成。\n", sep = "")
      cat("    └ 想完全离线生成它：在脚本上方 gtf_files 填入该物种的本地 GTF/GFF3 路径后重跑。\n")
    }
  }
}

cat("\n完成。生成文件（位于网页目录的 maps/ 子文件夹）：\n")
cat("  人（ENSG…）:    maps/genelength.tsv\n")
cat("  小鼠（ENSMUSG…）: maps/genelength_mouse.tsv\n")
cat("格式：两列 TSV，ensembl_gene_id ⇥ gene_length（bp，基因 span 长度 = end - start + 1）。\n")
