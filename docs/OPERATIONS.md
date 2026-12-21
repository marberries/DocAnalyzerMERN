# Operations Runbook

## Environment Check

Run a masked environment audit without printing secret values:

```bash
npm run check-env







bash << 'SLEEP_COMMITS_EOF'
set -euo pipefail

commit_staged() {
  local msg="$1"
  shift
  git add -- "$@"
  if ! git diff --cached --quiet; then
    git commit -m "$msg"
    REPO_COMMITS=$((REPO_COMMITS + 1))
  else
    echo "SKIP (already up to date): $msg"
  fi
}

apply_fences() {
  node -e 'const fs=require("fs"),p=process.argv[1],f=String.fromCharCode(96).repeat(3);fs.writeFileSync(p,fs.readFileSync(p,"utf8").replace(/__FENCE__/g,f));' "$1"
}

# ==========================================
# PART 1: DocAnalyzerMERN (8 commits)
# ==========================================
cd /Users/bauyrzhanmarat/DocAnalyzerMERN
REPO_COMMITS=0

# 1. .gitattributes
if [ ! -f .gitattributes ]; then
cat << 'FILE_EOF' > .gitattributes
* text=auto eol=lf

*.js text eol=lf
*.json text eol=lf
*.yml text eol=lf
*.yaml text eol=lf
*.md text eol=lf
*.sh text eol=lf

*.png binary
*.jpg binary
*.jpeg binary
*.pdf binary
*.docx binary
*.xlsx binary
