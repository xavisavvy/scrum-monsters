"""gen.py --name N --prompt-file F --images a.png [b.png c.png] --seeds 1 2 3 [--size 1024 1024] [--steps 8]
Images are names in the ComfyUI input folder. Prints the output files."""
import argparse, json, time, urllib.request, urllib.error
p = argparse.ArgumentParser(); a = p.add_argument
a('--name', required=True); a('--prompt-file', required=True); a('--images', nargs='+', required=True)
a('--seeds', nargs='+', type=int, default=[1]); a('--size', nargs=2, type=int, default=[1024, 1024]); a('--steps', type=int, default=8)
o = p.parse_args(); URL = 'http://127.0.0.1:8190'
def call(path, data=None):
    req = urllib.request.Request(URL + path, json.dumps(data).encode() if data else None, {'Content-Type': 'application/json'})
    try: return json.load(urllib.request.urlopen(req, timeout=30))
    except urllib.error.HTTPError as e: raise SystemExit(e.read().decode())
text = open(o.prompt_file, encoding='utf-8').read().strip()
def graph(seed):
    n = lambda t, **i: {'class_type': t, 'inputs': i}
    g = {'unet': n('UNETLoader', unet_name='qwen_image_edit_2509_fp8_e4m3fn.safetensors', weight_dtype='default'),
         'lora': n('LoraLoaderModelOnly', model=['unet', 0], lora_name='Qwen-Image-Edit-2509-Lightning-8steps-V1.0-bf16.safetensors', strength_model=1.0),
         'samp': n('ModelSamplingAuraFlow', model=['lora', 0], shift=3.0), 'norm': n('CFGNorm', model=['samp', 0], strength=1.0),
         'clip': n('CLIPLoader', clip_name='qwen_2.5_vl_7b_fp8_scaled.safetensors', type='qwen_image', device='default'),
         'vae': n('VAELoader', vae_name='qwen_image_vae.safetensors'),
         'lat': n('EmptySD3LatentImage', width=o.size[0], height=o.size[1], batch_size=1)}
    refs = {}
    for k, name in enumerate(o.images, 1):
        g[f'img{k}'] = n('LoadImage', image=name); refs[f'image{k}'] = [f'img{k}', 0]
    enc = lambda s: n('TextEncodeQwenImageEditPlus', clip=['clip', 0], vae=['vae', 0], prompt=s, **refs)
    g['pos'] = enc(text); g['neg'] = enc('')
    g['ks'] = n('KSampler', model=['norm', 0], positive=['pos', 0], negative=['neg', 0], latent_image=['lat', 0], seed=seed,
                steps=o.steps, cfg=1.0, sampler_name='euler', scheduler='simple', denoise=1.0)
    g['dec'] = n('VAEDecode', samples=['ks', 0], vae=['vae', 0])
    g['save'] = n('SaveImage', images=['dec', 0], filename_prefix=f'{o.name}-s{seed}')
    return g
for seed in o.seeds:
    t = time.time(); pid = call('/prompt', {'prompt': graph(seed)})['prompt_id']
    while True:
        h = call('/history/' + pid).get(pid)
        if h: break
        time.sleep(1)
    if h['status']['status_str'] != 'success': raise SystemExit(json.dumps(h['status'])[:3000])
    print(h['outputs']['save']['images'][0]['filename'], f'{time.time()-t:.0f}s', flush=True)
