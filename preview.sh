#!/usr/bin/env bash
# Preview the front page locally, rendered the way GitHub Pages builds it.
#
# Usage: ./preview.sh [--port N] [--data] [--build [FILE]]
#   (no options)    serve the site at http://127.0.0.1:4000/ until Ctrl-C
#   --port N        serve on port N instead
#   --data          first refresh the git-ignored data files with the gh CLI:
#                   assets/data/github.json (GitHub card) and
#                   _data/rave_pipelines.json ("modules" badge)
#   --build [FILE]  render index.md once into FILE (default: index.html in the
#                   cache folder below), print where, and exit
#
# Edit, then reload the browser: the page is rendered again when index.md,
# _config.yml or a file in _layouts/, _includes/ or _data/ has changed. Every
# other file (assets/) is served straight from this folder, never cached.
#
# What it runs: Liquid on index.md (with site, page and site.data), kramdown,
# then the layout from _layouts/, using the gem versions and kramdown options
# of GitHub Pages' Jekyll (actions/jekyll-build-pages@v1 = github-pages 232).
# It is not all of Jekyll: no plugins and no {% include %}, and only index.md
# is rendered. Liquid filters that Jekyll adds are missing too, except
# relative_url, absolute_url, jsonify and markdownify; any other filter stops
# the preview with an error, where Jekyll would have run it.
# Don't preview with pandoc instead: it parses Markdown inside HTML blocks
# such as <div>, which kramdown leaves as raw text.
#
# Needs ruby and python3 (the ones macOS ships are fine). The first run
# installs the pure-Ruby gems liquid, kramdown, kramdown-parser-gfm and rouge
# into ~/.cache/dipterix.github.io-preview/gems, not into the system Ruby.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
cache="${XDG_CACHE_HOME:-$HOME/.cache}/dipterix.github.io-preview"
port=4000
fetch_data=false
build=""

while [ $# -gt 0 ]; do
  case "$1" in
    -p | --port) port="${2:?--port needs a number}"; shift 2 ;;
    -d | --data) fetch_data=true; shift ;;
    -b | --build)
      build="$cache/index.html"; shift
      if [ $# -gt 0 ] && [ "${1#-}" = "$1" ]; then build="$1"; shift; fi ;;
    -h | --help) sed -n '2,/^set -euo/{/^set -euo/d;s/^# \{0,1\}//;p;}' "$0"; exit 0 ;;
    *) echo "Unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
done

for cmd in ruby python3; do
  command -v "$cmd" > /dev/null || { echo "$cmd is not installed; the preview needs it." >&2; exit 1; }
done
mkdir -p "$cache"

# --- Gems: the versions in github-pages 232 ----------------------------------
export GEM_HOME="$cache/gems"
gems=(liquid:4.0.4 kramdown:2.4.0 kramdown-parser-gfm:1.1.0 rouge:3.30.0)
activate=""
for g in "${gems[@]}"; do activate+="gem '${g%%:*}', '${g##*:}'; "; done
if ! ruby -e "$activate" 2> /dev/null; then
  echo "Installing ${gems[*]} into $GEM_HOME"
  # One at a time, so kramdown-parser-gfm reuses kramdown 2.4.0 instead of
  # pulling the newest kramdown
  for g in "${gems[@]}"; do
    gem install --no-document --conservative "$g" > /dev/null
  done
  ruby -e "$activate"
fi

# --- Data files --------------------------------------------------------------
if $fetch_data; then
  GH_USER="${GH_USER:-dipterix}" bash "$root/.github/scripts/github-stats.sh" "$root/assets/data/github.json"
  bash "$root/.github/scripts/rave-modules.sh" "$root/_data/rave_pipelines.json"
else
  [ -f "$root/assets/data/github.json" ] ||
    echo "Note: no assets/data/github.json, so the GitHub card says it is not available; run with --data to fetch it."
  [ -f "$root/_data/rave_pipelines.json" ] ||
    echo "Note: no _data/rave_pipelines.json, so the modules badge reads \"unknown\"; run with --data to fetch it."
fi

# --- Renderer (Ruby) ---------------------------------------------------------
cat > "$cache/render.rb" <<'RUBY'
# Written by preview.sh. Renders index.md into one HTML file like Jekyll 3.10
# under github-pages 232: Liquid on the page, kramdown, then the layout chain.
# Usage: ruby render.rb <site folder> <output.html>
gem 'liquid', '4.0.4'
gem 'kramdown', '2.4.0'
gem 'kramdown-parser-gfm', '1.1.0'
gem 'rouge', '3.30.0'
require 'liquid'
require 'kramdown'
require 'kramdown-parser-gfm'
require 'date'
require 'json'
require 'yaml'

root, out = ARGV
abort 'usage: ruby render.rb <site folder> <output.html>' unless root && out
PAGE = 'index.md'

def load_yaml(text, file)
  YAML.safe_load(text, permitted_classes: [Date, Time], aliases: true, filename: file) || {}
end

# Jekyll's front matter pattern; the page or layout is what follows it. Also
# returns how many lines the front matter took, to give errors file lines.
def read_with_front_matter(path)
  src = File.read(path, encoding: 'bom|utf-8')
  m = src.match(/\A(---\s*\n.*?\n?)^((---|\.\.\.)\s*$\n?)/m) or return [{}, src, 0]
  [load_yaml(m[1], path), m.post_match, m[0].count("\n")]
end

# _data/<name>.{json,yml,yaml,csv,tsv} -> site.data.<name>; folders nest
def read_data(dir)
  return {} unless File.directory?(dir)
  Dir.children(dir).sort.reject { |f| f.start_with?('.') }.each_with_object({}) do |f, data|
    path = File.join(dir, f)
    key = File.basename(f, '.*')
    if File.directory?(path)
      data[f] = read_data(path)
    else
      case File.extname(f).downcase
      when '.json' then data[key] = JSON.parse(File.read(path))
      when '.yml', '.yaml' then data[key] = load_yaml(File.read(path), path)
      when '.csv', '.tsv'
        require 'csv'
        data[key] = CSV.read(path, headers: true, col_sep: f.end_with?('.tsv') ? "\t" : ',').map(&:to_h)
      end
    end
  end
end

config_file = File.join(root, '_config.yml')
config = File.exist?(config_file) ? load_yaml(File.read(config_file), config_file) : {}
site = { 'baseurl' => '', 'url' => '' }.merge(config)
           .merge('time' => Time.now, 'data' => read_data(File.join(root, '_data')))

# kramdown options: Jekyll 3.10's defaults, then github-pages' DEFAULTS, then
# _config.yml's kramdown:, then github-pages' OVERRIDES, then Jekyll's setup
kramdown = {
  'auto_ids' => true, 'toc_levels' => '1..6', 'entity_output' => 'as_char',
  'smart_quotes' => 'lsquo,rsquo,ldquo,rdquo', 'input' => 'GFM', 'hard_wrap' => false,
  'guess_lang' => true, 'footnote_nr' => 1, 'show_warnings' => false,
  'gfm_quirks' => 'paragraph_end', 'syntax_highlighter_opts' => { 'default_lang' => 'plaintext' },
}.merge(config['kramdown'] || {})
 .merge('template' => '', 'math_engine' => 'mathjax', 'syntax_highlighter' => 'rouge')
kramdown['syntax_highlighter_opts'] = { 'default_lang' => 'plaintext' }
  .merge(kramdown['syntax_highlighter_opts'] || {}).merge('guess_lang' => kramdown['guess_lang'])
KRAMDOWN = kramdown.transform_keys(&:to_sym)
KRAMDOWN[:syntax_highlighter_opts] = KRAMDOWN[:syntax_highlighter_opts].transform_keys(&:to_sym)

# The Jekyll filters this preview knows. strict_filters makes any other
# filter an error, so a filter the preview lacks never vanishes silently.
module JekyllFilters
  def relative_url(input)
    return input if input.nil? || input.to_s.include?('://')
    base = @context['site']['baseurl'].to_s.chomp('/')
    "#{base}/#{input.to_s.sub(%r{\A/+}, '')}"
  end

  def absolute_url(input)
    return input if input.nil? || input.to_s.include?('://')
    "#{@context['site']['url'].to_s.chomp('/')}#{relative_url(input)}"
  end

  def jsonify(input)
    input.to_json
  end

  def markdownify(input)
    Kramdown::Document.new(input.to_s, KRAMDOWN).to_html
  end
end
Liquid::Template.error_mode = :warn # Jekyll's default
Liquid::Template.register_filter(JekyllFilters)

# Liquid counts lines from the end of the front matter (so does Jekyll's
# error message); offset turns them into lines of the file
def liquid(src, file, offset, assigns)
  file_lines = ->(msg) { msg.to_s.gsub(/\(line (\d+)\)/) { "(line #{Regexp.last_match(1).to_i + offset})" } }
  template = Liquid::Template.parse(src, line_numbers: true)
  template.warnings.each { |w| warn "#{file}: Liquid warning: #{file_lines.call(w)}" }
  template.render!(assigns, strict_filters: true)
rescue Liquid::Error => e
  abort "#{file}: #{file_lines.call(e.message)}"
end

front, body, offset = read_with_front_matter(File.join(root, PAGE))
page = front.merge('path' => PAGE, 'name' => PAGE, 'dir' => '/', 'url' => '/')

doc = Kramdown::Document.new(liquid(body, PAGE, offset, 'site' => site, 'page' => page), KRAMDOWN)
content = doc.to_html
doc.warnings.each { |w| warn "#{PAGE}: kramdown warning: #{w}" }
page['content'] = content

# A page without a layout key gets "default" (GitHub Pages' jekyll-default-layout)
layout = page.key?('layout') ? page['layout'] : 'default'
layouts = File.join(root, '_layouts')
while layout && !%w[none null].include?(layout.to_s)
  file = File.directory?(layouts) &&
         Dir.children(layouts).sort.find { |f| File.basename(f, '.*') == layout.to_s }
  abort "#{PAGE}: no layout \"#{layout}\" in _layouts/" unless file
  layout_front, layout_src, offset = read_with_front_matter(File.join(layouts, file))
  content = liquid(layout_src, "_layouts/#{file}", offset,
                   'site' => site, 'page' => page, 'layout' => layout_front, 'content' => content)
  layout = layout_front['layout']
end

File.write("#{out}.tmp", content)
File.rename("#{out}.tmp", out)
RUBY

if [ -n "$build" ]; then
  mkdir -p "$(dirname "$build")"
  ruby "$cache/render.rb" "$root" "$build"
  echo "Wrote $build"
  exit 0
fi

# --- Server (Python) ---------------------------------------------------------
cat > "$cache/serve.py" <<'PY'
# Written by preview.sh. Serves the rendered index.md at / and the site's
# other files from the site folder, on 127.0.0.1 only.
# Usage: python3 serve.py <site folder> <cache folder> <port>
import html, http.server, io, os, subprocess, sys, threading, time, urllib.parse

root, cache, port = sys.argv[1], sys.argv[2], int(sys.argv[3])
page = os.path.join(cache, 'index.html')
render = ['ruby', os.path.join(cache, 'render.rb'), root, page]
sources = ['index.md', '_config.yml', '_layouts', '_includes', '_data']
state = {'stamp': None, 'error': None}
lock = threading.Lock()

def stamp():
    """Modification times of every file the rendered page is made from."""
    found = []
    for name in sources:
        path = os.path.join(root, name)
        for folder, _, files in os.walk(path) if os.path.isdir(path) else [(root, [], [name])]:
            for f in files:
                full = os.path.join(folder, f)
                if os.path.isfile(full):
                    found.append((full, os.stat(full).st_mtime_ns))
    return sorted(found)

def rendered():
    """The page as (status, bytes), rendered again if a source changed."""
    with lock:
        now = stamp()
        if now != state['stamp']:
            start = time.time()
            run = subprocess.run(render, capture_output=True, text=True)
            sys.stderr.write(run.stderr)
            state['stamp'] = now
            state['error'] = None if run.returncode == 0 else (run.stderr or 'render.rb failed').strip()
            print('Rendered index.md in %.2f s%s' % (time.time() - start, ' with an ERROR' if state['error'] else ''),
                  flush=True)
        if state['error']:
            return 500, ('<!doctype html><title>Preview error</title><h1>index.md did not render</h1>'
                         '<pre style="white-space:pre-wrap">%s</pre><p>Fix it and reload.</p>'
                         % html.escape(state['error'])).encode()
        with open(page, 'rb') as f:
            return 200, f.read()

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=root, **kwargs)

    def send_head(self):
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        if path in ('/', '/index.html'):
            status, body = rendered()
            self.send_response(status)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            return io.BytesIO(body)
        # Jekyll doesn't publish files or folders whose names start with _ or .
        if any(part.startswith(('_', '.')) for part in path.split('/') if part):
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')  # so edited assets show on reload
        super().end_headers()

    def log_request(self, code='-', size='-'):
        if str(code).isdigit() and int(code) >= 400:  # only log what went wrong
            super().log_request(code, size)

    def log_error(self, *args):
        pass  # log_request above already reports the failed request

rendered()
try:
    server = http.server.ThreadingHTTPServer(('127.0.0.1', port), Handler)
except OSError as e:
    sys.exit('Cannot serve on port %d (%s); try ./preview.sh --port %d' % (port, e.strerror, port + 1))
print('Preview at http://127.0.0.1:%d/ (Ctrl-C to stop)' % port, flush=True)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
PY

exec python3 "$cache/serve.py" "$root" "$cache" "$port"
