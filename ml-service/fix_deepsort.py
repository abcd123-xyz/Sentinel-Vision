"""
Patches deep_sort_realtime's embedder_pytorch.py to remove the
pkg_resources dependency which is broken in Python 3.12 venvs.
Replaces it with direct os.path resolution.
"""
import os
import deep_sort_realtime

path = os.path.join(
    os.path.dirname(deep_sort_realtime.__file__),
    'embedder', 'embedder_pytorch.py'
)

with open(path, 'r') as f:
    content = f.read()

if 'pkg_resources' not in content:
    print('Already patched or no pkg_resources found.')
else:
    # Build the weights base path relative to the embedder file itself
    weights_base = os.path.join(
        os.path.dirname(path), 'weights'
    ).replace('\\', '/')

    # Replace import
    content = content.replace(
        'import pkg_resources',
        '# pkg_resources removed — Python 3.12 compat patch'
    )

    # Replace resource_filename calls with direct paths
    import re
    def replace_resource(m):
        filename = m.group(1)
        # filename is like "embedder/weights/foo.pt"
        # we want just the basename part after embedder/weights/
        parts = filename.replace('embedder/weights/', '')
        return f'os.path.join(os.path.dirname(os.path.abspath(__file__)), "weights", "{parts}")'

    content = re.sub(
        r'pkg_resources\.resource_filename\(\s*"deep_sort_realtime",\s*"([^"]+)"\s*\)',
        replace_resource,
        content
    )

    with open(path, 'w') as f:
        f.write(content)
    print(f'Patched: {path}')

# Verify
from deep_sort_realtime.deepsort_tracker import DeepSort
t = DeepSort(max_age=30)
print('DeepSORT import OK')
