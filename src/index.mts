import p from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import panels from './panels.mjs';
import keepBigHalftone from './descreen/keep-big-halftone.mjs';

export type {Box, Detection} from './yolo.mjs';

const ___dirname = typeof module !== 'undefined' && typeof __dirname !== 'undefined' ? __dirname : p.dirname(fileURLToPath(import.meta.url));

export type Formats =
	| 'bmp'
	| 'dib'
	| 'exr'
	| 'hdr'
	| 'jpe'
	| 'jpeg'
	| 'jpg'
	| 'pbm'
	| 'pgm'
	| 'pic'
	| 'png'
	| 'pnm'
	| 'ppm'
	| 'pxm'
	| 'ras'
	| 'sr'
	| 'tif'
	| 'tiff'
	| 'webp';

export type ModelType = 'upscale' | 'descreen' | 'descreen-mask' | 'artifact-removal' | 'panels' | 'custom';
export type Upscaler = 'upscayl';
export type Speed = 'Very Fast' | 'Fast' | 'Medium' | 'Slow' | 'Very Slow';

export interface UpscalerObject {
	name: string;
	binary: string;
	platforms: Partial<Record<NodeJS.Platform, Partial<Record<NodeJS.Architecture, string>>>>;
}

const upscalers: Record<Upscaler, UpscalerObject> = {
	upscayl: {
		name: 'Upscayl',
		binary: 'upscayl-bin',
		platforms: {
			darwin: {
				x64: 'mac/x64/upscayl/upscayl-bin.app',
				arm64: 'mac/arm64/upscayl/upscayl-bin.app',
			},
			win32: {
				x64: 'win/x64/upscayl/upscayl-bin.exe',
				arm64: 'win/arm64/upscayl/upscayl-bin.exe',
			},
			linux: {
				x64: 'linux/x64/upscayl/upscayl-bin',
				arm64: 'linux/arm64/upscayl/upscayl-bin',
			},
		},
	},
}

export type ScaleFiles = Record<number, Model | Record<number, Model>>;

export interface ModelObject {
	key?: Model;
	name: string;
	upscaler: Upscaler;
	type?: ModelType;
	tileSize?: number;
	tileSizeFromMem?: number | string; // Model memory usage in MB measured at T:MB,... for auto tile estimation, if a number is provided it represents the memory usage at 128:Number
	tileAlignment?: number; // Multiple to which tile input dimensions are padded, 1 disables alignment.
	tileProfile?: string | Record<number, string>;
	fp32?: boolean;
	scales: number[];
	scaleStrategy?: 'native' | 'iterative';
	noise: number[] | undefined;
	latency: number;
	speed?: Speed;
	modelsPath?: string;
	folder: string;
	path?: string;
	files: string[];
	scaleFiles?: ScaleFiles;
	supportCurrentPlatform?: boolean;
	custom?: boolean;
}

const tileMemoryProfiles = {
	MoSRV2: '128:154,256:374,512:1191,1024:2290',
	MoSRV2_Fast: '128:57,256:187,512:618,1024:1167',
	MoSRV2_PS: '128:65,256:65,512:97,1024:212',
	MoSRV2_PS_Quality: '128:408,256:424,512:543,1024:793',
	MoSRV2_Multiscale: '128:172,256:412,512:1322,1024:3139', // Only tested in scale 1x
	MoSRV2_Multiscale_Fast: '128:141,256:189,512:446,1024:1037', // Only tested in scale 1x
	MoSRV2_Multiscale_Mask_Fast: '128:32,256:51,512:96,1024:266', // Only tested in scale 1x
	Compact: '128:41,256:201,512:573,1024:1026',
	ESRGAN: '128:291,256:558,512:1543',
	ESRGAN_Upscale: '128:970,256:2963',
	ESRGAN_LITE: '128:335,256:554,512:1654',
	ESRGAN_LITE_Upscale: '128:455,256:1453,512:5382',
	RealCUGAN: '128:368,256:817,512:3115', // '128:224,256:382,512:1876,1024:5870', // Higer memory usage observed is in 3x scale
	Waifu2x_CUnet: '128:99,256:434,512:1587,1024:5941',
	Waifu2x_UpConv: '128:79,256:240,512:860,1024:3377',
};

let models: Record<ModelType, Record<string, ModelObject>> = {
	upscale: {
		'opencomic-ai-upscale-fast-v3': {
			name: 'OpenComic AI Upscale Fast v3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2_Fast,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 0.63,
			folder: './models',
			files: [
				'opencomic-ai-upscale-2x-fast-v3.bin',
				'opencomic-ai-upscale-2x-fast-v3.param',
				'opencomic-ai-upscale-3x-fast-v3.bin',
				'opencomic-ai-upscale-3x-fast-v3.param',
				'opencomic-ai-upscale-4x-fast-v3.bin',
				'opencomic-ai-upscale-4x-fast-v3.param',
			],
			scaleFiles: {
				2: 'opencomic-ai-upscale-2x-fast-v3',
				3: 'opencomic-ai-upscale-3x-fast-v3',
				4: 'opencomic-ai-upscale-4x-fast-v3',
			},
		},
		'opencomic-ai-upscale-balanced-v3': {
			name: 'OpenComic AI Upscale Balanced v3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 2.59,
			folder: './models',
			files: [
				'opencomic-ai-upscale-2x-balanced-v3.bin',
				'opencomic-ai-upscale-2x-balanced-v3.param',
				'opencomic-ai-upscale-3x-balanced-v3.bin',
				'opencomic-ai-upscale-3x-balanced-v3.param',
				'opencomic-ai-upscale-4x-balanced-v3.bin',
				'opencomic-ai-upscale-4x-balanced-v3.param',
			],
			scaleFiles: {
				2: 'opencomic-ai-upscale-2x-balanced-v3',
				3: 'opencomic-ai-upscale-3x-balanced-v3',
				4: 'opencomic-ai-upscale-4x-balanced-v3',
			},
		},
		'opencomic-ai-upscale-compact-v2': {
			name: 'OpenComic AI Upscale Fast v2',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 0.63,
			folder: './models',
			files: [
				'opencomic-ai-upscale-2x-compact-v2.bin',
				'opencomic-ai-upscale-2x-compact-v2.param',
				'opencomic-ai-upscale-3x-compact-v2.bin',
				'opencomic-ai-upscale-3x-compact-v2.param',
				'opencomic-ai-upscale-4x-compact-v2.bin',
				'opencomic-ai-upscale-4x-compact-v2.param',
			],
			scaleFiles: {
				2: 'opencomic-ai-upscale-2x-compact-v2',
				3: 'opencomic-ai-upscale-3x-compact-v2',
				4: 'opencomic-ai-upscale-4x-compact-v2',
			},
		},
		'opencomic-ai-upscale-lite-v2': {
			name: 'OpenComic AI Upscale Balanced v2',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_LITE_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 2.59,
			folder: './models',
			files: [
				'opencomic-ai-upscale-2x-lite-v2.bin',
				'opencomic-ai-upscale-2x-lite-v2.param',
				'opencomic-ai-upscale-3x-lite-v2.bin',
				'opencomic-ai-upscale-3x-lite-v2.param',
				'opencomic-ai-upscale-4x-lite-v2.bin',
				'opencomic-ai-upscale-4x-lite-v2.param',
			],
			scaleFiles: {
				2: 'opencomic-ai-upscale-2x-lite-v2',
				3: 'opencomic-ai-upscale-3x-lite-v2',
				4: 'opencomic-ai-upscale-4x-lite-v2',
			},
		},
		'opencomic-ai-upscale-v2': {
			name: 'OpenComic AI Upscale Quality v2',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 8.36,
			folder: './models',
			files: [
				'opencomic-ai-upscale-2x-v2.bin',
				'opencomic-ai-upscale-2x-v2.param',
				'opencomic-ai-upscale-3x-v2.bin',
				'opencomic-ai-upscale-3x-v2.param',
				'opencomic-ai-upscale-4x-v2.bin',
				'opencomic-ai-upscale-4x-v2.param',
			],
			scaleFiles: {
				2: 'opencomic-ai-upscale-2x-v2',
				3: 'opencomic-ai-upscale-3x-v2',
				4: 'opencomic-ai-upscale-4x-v2',
			},
		},
		'opencomic-ai-upscale-compact': {
			name: 'OpenComic AI Upscale Fast',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 0.63,
			folder: './models',
			files: [
				'opencomic-ai-upscale-2x-compact.bin',
				'opencomic-ai-upscale-2x-compact.param',
				'opencomic-ai-upscale-3x-compact.bin',
				'opencomic-ai-upscale-3x-compact.param',
				'opencomic-ai-upscale-4x-compact.bin',
				'opencomic-ai-upscale-4x-compact.param',
			],
			scaleFiles: {
				2: 'opencomic-ai-upscale-2x-compact',
				3: 'opencomic-ai-upscale-3x-compact',
				4: 'opencomic-ai-upscale-4x-compact',
			},
		},
		'opencomic-ai-upscale-lite': {
			name: 'OpenComic AI Upscale Balanced',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_LITE_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 2.59,
			folder: './models',
			files: [
				'opencomic-ai-upscale-2x-lite.bin',
				'opencomic-ai-upscale-2x-lite.param',
				'opencomic-ai-upscale-3x-lite.bin',
				'opencomic-ai-upscale-3x-lite.param',
				'opencomic-ai-upscale-4x-lite.bin',
				'opencomic-ai-upscale-4x-lite.param',
			],
			scaleFiles: {
				2: 'opencomic-ai-upscale-2x-lite',
				3: 'opencomic-ai-upscale-3x-lite',
				4: 'opencomic-ai-upscale-4x-lite',
			},
		},
		'opencomic-ai-upscale': {
			name: 'OpenComic AI Upscale Quality',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 8.36,
			folder: './models',
			files: [
				'opencomic-ai-upscale-2x.bin',
				'opencomic-ai-upscale-2x.param',
				'opencomic-ai-upscale-3x.bin',
				'opencomic-ai-upscale-3x.param',
				'opencomic-ai-upscale-4x.bin',
				'opencomic-ai-upscale-4x.param',
			],
			scaleFiles: {
				2: 'opencomic-ai-upscale-2x',
				3: 'opencomic-ai-upscale-3x',
				4: 'opencomic-ai-upscale-4x',
			},
		},
		'realcugan': {
			name: 'RealCUGAN',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.RealCUGAN,
			tileProfile: {
				2: 'realcugan-x2',
				3: 'realcugan-x3',
				4: 'realcugan-x4',
			},
			scales: [2, 3, 4],
			noise: [-1, 0, 3],
			latency: 2.96,
			folder: './realcugan/models',
			files: [
				'up2x-conservative.bin',
				'up2x-conservative.param',
				/*'up2x-denoise1x.bin',
				'up2x-denoise1x.param',
				'up2x-denoise2x.bin',
				'up2x-denoise2x.param',*/
				'up2x-denoise3x.bin',
				'up2x-denoise3x.param',
				'up2x-no-denoise.bin',
				'up2x-no-denoise.param',
				'up3x-conservative.bin',
				'up3x-conservative.param',
				'up3x-denoise3x.bin',
				'up3x-denoise3x.param',
				'up3x-no-denoise.bin',
				'up3x-no-denoise.param',
				'up4x-conservative.bin',
				'up4x-conservative.param',
				'up4x-denoise3x.bin',
				'up4x-denoise3x.param',
				'up4x-no-denoise.bin',
				'up4x-no-denoise.param',
			],
			scaleFiles: {
				2: {
					'-1': 'up2x-conservative',
					0: 'up2x-no-denoise',
					3: 'up2x-denoise3x',
				},
				3: {
					'-1': 'up3x-conservative',
					0: 'up3x-no-denoise',
					3: 'up3x-denoise3x',
				},
				4: {
					'-1': 'up4x-conservative',
					0: 'up4x-no-denoise',
					3: 'up4x-denoise3x',
				},
			},
		},
		'realesr-animevideov3': {
			name: 'RealESR AnimeVideo v3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 1.36,
			folder: './models',
			files: [
				'realesr-animevideov3-x2.bin',
				'realesr-animevideov3-x2.param',
				'realesr-animevideov3-x3.bin',
				'realesr-animevideov3-x3.param',
				'realesr-animevideov3-x4.bin',
				'realesr-animevideov3-x4.param',
			],
		},
		'realesrgan-x4plus': {
			name: 'RealESRGAN x4 Plus',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.44,
			folder: './models',
			files: [
				'realesrgan-x4plus.bin',
				'realesrgan-x4plus.param',
			],
		},
		'realesrgan-x4plus-anime': {
			name: 'RealESRGAN x4 Plus Anime',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 3.61,
			folder: './models',
			files: [
				'realesrgan-x4plus-anime.bin',
				'realesrgan-x4plus-anime.param',
			],
		},
		'realesrnet-x4plus': {
			name: 'RealESRNet x4 Plus',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.35,
			folder: './models',
			files: [
				'realesrnet-x4plus.bin',
				'realesrnet-x4plus.param',
			],
		},
		'waifu2x-models-cunet': {
			name: 'Waifu2x CUnet',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Waifu2x_CUnet,
			tileProfile: 'realcugan-x2',
			scales: [2, 4, 8],
			scaleStrategy: 'iterative',
			noise: [-1, 0, 1, 2, 3],
			latency: 5.2,
			folder: './waifu2x/models',
			files: [
				'waifu2x-cunet-noise0_scale2.0x_model.bin',
				'waifu2x-cunet-noise0_scale2.0x_model.param',
				'waifu2x-cunet-noise1_scale2.0x_model.bin',
				'waifu2x-cunet-noise1_scale2.0x_model.param',
				'waifu2x-cunet-noise2_scale2.0x_model.bin',
				'waifu2x-cunet-noise2_scale2.0x_model.param',
				'waifu2x-cunet-noise3_scale2.0x_model.bin',
				'waifu2x-cunet-noise3_scale2.0x_model.param',
				'waifu2x-cunet-scale2.0x_model.bin',
				'waifu2x-cunet-scale2.0x_model.param',
			],
			scaleFiles: {
				2: {
					'-1': 'waifu2x-cunet-scale2.0x_model',
					0: 'waifu2x-cunet-noise0_scale2.0x_model',
					1: 'waifu2x-cunet-noise1_scale2.0x_model',
					2: 'waifu2x-cunet-noise2_scale2.0x_model',
					3: 'waifu2x-cunet-noise3_scale2.0x_model',
				},
			}
		},
		'waifu2x-models-upconv': {
			name: 'Waifu2x UpConv',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Waifu2x_UpConv,
			tileProfile: 'waifu2x-upconv7-x2',
			scales: [2, 4, 8],
			scaleStrategy: 'iterative',
			noise: [-1, 0, 1, 2, 3],
			latency: 2.61,
			folder: './waifu2x/models',
			files: [
				'waifu2x-upconv-noise0_scale2.0x_model.bin',
				'waifu2x-upconv-noise0_scale2.0x_model.param',
				'waifu2x-upconv-noise1_scale2.0x_model.bin',
				'waifu2x-upconv-noise1_scale2.0x_model.param',
				'waifu2x-upconv-noise2_scale2.0x_model.bin',
				'waifu2x-upconv-noise2_scale2.0x_model.param',
				'waifu2x-upconv-noise3_scale2.0x_model.bin',
				'waifu2x-upconv-noise3_scale2.0x_model.param',
				'waifu2x-upconv-scale2.0x_model.bin',
				'waifu2x-upconv-scale2.0x_model.param',
			],
			scaleFiles: {
				2: {
					'-1': 'waifu2x-upconv-scale2.0x_model',
					0: 'waifu2x-upconv-noise0_scale2.0x_model',
					1: 'waifu2x-upconv-noise1_scale2.0x_model',
					2: 'waifu2x-upconv-noise2_scale2.0x_model',
					3: 'waifu2x-upconv-noise3_scale2.0x_model',
				},
			}
		},
		'4x-WTP-ColorDS': {
			name: 'WTP ColorDS',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.53,
			folder: './models',
			files: [
				'4x-WTP-ColorDS.bin',
				'4x-WTP-ColorDS.param',
			],
		},
		'remacri-4x': {
			name: 'Remacri',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.84,
			folder: './models',
			files: [
				'remacri-4x.bin',
				'remacri-4x.param',
			],
		},
		'ultramix-balanced-4x': {
			name: 'Ultramix Balanced',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 10,
			folder: './models',
			files: [
				'ultramix-balanced-4x.bin',
				'ultramix-balanced-4x.param',
			],
		},
		'ultrasharp-4x': {
			name: 'Ultrasharp',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.73,
			folder: './models',
			files: [
				'ultrasharp-4x.bin',
				'ultrasharp-4x.param',
			],
		},
		/*'2x-AnimeSharpV4_RCAN_fp16_op17': {
			name: 'AnimeSharpV4 RCAN',
			upscaler: 'upscayl',
			scales: [2],
			noise: undefined,
			latency: 0,
			folder: './models',
			files: [
				'2x-AnimeSharpV4_RCAN_fp16_op17.bin',
				'2x-AnimeSharpV4_RCAN_fp16_op17.param',
			],
		},*/
		'4xInt-RemAnime': {
			name: 'Int-RemAnime',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.46,
			folder: './models',
			files: [
				'4xInt-RemAnime.bin',
				'4xInt-RemAnime.param',
			],
		},
		'AI-Forever_x4plus': {
			name: 'AI-Forever x4plus',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.55,
			folder: './models',
			files: [
				'AI-Forever_x4plus.bin',
				'AI-Forever_x4plus.param',
			],
		},
		'4xNomosWebPhoto_esrgan': {
			name: 'Nomos Web Photo ESRGAN',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.77,
			folder: './models',
			files: [
				'4xNomosWebPhoto_esrgan.bin',
				'4xNomosWebPhoto_esrgan.param',
			],
		},
		'4xHFA2k': {
			name: 'HFA2k',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.69,
			folder: './models',
			files: [
				'4xHFA2k.bin',
				'4xHFA2k.param',
			],
		},
		'4xLSDIRCompactC3': {
			name: 'LSDIR Compact C3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 1.31,
			folder: './models',
			files: [
				'4xLSDIRCompactC3.bin',
				'4xLSDIRCompactC3.param',
			],
		},
		'4xLSDIRplusC': {
			name: 'LSDIR Plus C',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.51,
			folder: './models',
			files: [
				'4xLSDIRplusC.bin',
				'4xLSDIRplusC.param',
			],
		},
		'4x_NMKD-Siax_200k': {
			name: 'NMKD Siax',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.67,
			folder: './models',
			files: [
				'4x_NMKD-Siax_200k.bin',
				'4x_NMKD-Siax_200k.param',
			],
		},
		'4xNomos8kSC': {
			name: 'Nomos 8k SC',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.58,
			folder: './models',
			files: [
				'4xNomos8kSC.bin',
				'4xNomos8kSC.param',
			],
		},
		'RealESRGAN_General_WDN_x4_v3': {
			name: 'RealESRGAN General WDN v3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 1.6,
			folder: './models',
			files: [
				'RealESRGAN_General_WDN_x4_v3.bin',
				'RealESRGAN_General_WDN_x4_v3.param',
			],
		},
		'RealESRGAN_General_x4_v3': {
			name: 'RealESRGAN General v3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 1.35,
			folder: './models',
			files: [
				'RealESRGAN_General_x4_v3.bin',
				'RealESRGAN_General_x4_v3.param',
			],
		},
		'uniscale_restore_x4': {
			name: 'Uniscale Restore x4',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.51,
			folder: './models',
			files: [
				'uniscale_restore_x4.bin',
				'uniscale_restore_x4.param',
			],
		},
		'unknown-2.0.1': {
			name: 'Unknown 2.0.1',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_Upscale,
			scales: [2, 3, 4],
			noise: undefined,
			latency: 9.87,
			folder: './models',
			files: [
				'unknown-2.0.1.bin',
				'unknown-2.0.1.param',
			],
		},
	},
	descreen: {
		'opencomic-ai-descreen-hard-fast-v4-preview': {
			name: 'OpenComic AI Descreen Hard Fast v4 Preview',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2_Multiscale_Fast,
			tileAlignment: 16,
			fp32: true, // Workaround for NVIDIA GPUs. TODO: Remove once FP16 Vulkan errors on NVIDIA GPUs are resolved: https://github.com/ollm/opencomic-ai-bin/issues/1 and https://github.com/ollm/OpenComic/issues/504#issuecomment-6582748039
			scales: [1],
			noise: undefined,
			latency: 0.82,
			folder: './models',
			files: [
				'opencomic-ai-descreen-hard-fast-v4-preview.bin',
				'opencomic-ai-descreen-hard-fast-v4-preview.param',
			],
		},
		'opencomic-ai-descreen-hard-balanced-v4-preview': {
			name: 'OpenComic AI Descreen Hard Balanced v4 Preview',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2_Multiscale,
			tileAlignment: 16,
			fp32: true, // Workaround for NVIDIA GPUs. TODO: Remove once FP16 Vulkan errors on NVIDIA GPUs are resolved: https://github.com/ollm/opencomic-ai-bin/issues/1 and https://github.com/ollm/OpenComic/issues/504#issuecomment-6582748039
			scales: [1],
			noise: undefined,
			latency: 2.5,
			folder: './models',
			files: [
				'opencomic-ai-descreen-hard-balanced-v4-preview.bin',
				'opencomic-ai-descreen-hard-balanced-v4-preview.param',
			],
		},
		'opencomic-ai-descreen-hard-fast-v3-256': {
			name: 'OpenComic AI Descreen Hard Fast v3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2_Fast,
			scales: [1],
			noise: undefined,
			latency: 0.52,
			folder: './models',
			files: [
				'opencomic-ai-descreen-hard-fast-v3-256.bin',
				'opencomic-ai-descreen-hard-fast-v3-256.param',
			],
		},
		'opencomic-ai-descreen-hard-balanced-v3-256': {
			name: 'OpenComic AI Descreen Hard Balanced v3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2,
			scales: [1],
			noise: undefined,
			latency: 3,
			folder: './models',
			files: [
				'opencomic-ai-descreen-hard-balanced-v3-256.bin',
				'opencomic-ai-descreen-hard-balanced-v3-256.param',
			],
		},
		'opencomic-ai-descreen-hard-compact-v2': {
			name: 'OpenComic AI Descreen Hard Fast v2',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [1],
			noise: undefined,
			latency: 0.52,
			folder: './models',
			files: [
				'opencomic-ai-descreen-hard-compact-v2.bin',
				'opencomic-ai-descreen-hard-compact-v2.param',
			],
		},
		'opencomic-ai-descreen-hard-lite-v2': {
			name: 'OpenComic AI Descreen Hard Balanced v2',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_LITE,
			scales: [1],
			noise: undefined,
			latency: 3,
			folder: './models',
			files: [
				'opencomic-ai-descreen-hard-lite-v2.bin',
				'opencomic-ai-descreen-hard-lite-v2.param',
			],
		},
		'opencomic-ai-descreen-hard-v2': {
			name: 'OpenComic AI Descreen Hard Quality v2',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN,
			scales: [1],
			noise: undefined,
			latency: 8.67,
			folder: './models',
			files: [
				'opencomic-ai-descreen-hard-v2.bin',
				'opencomic-ai-descreen-hard-v2.param',
			],
		},
		'opencomic-ai-descreen-hard-compact': {
			// name: 'OpenComic AI Descreen Hard Compact',
			name: 'OpenComic AI Descreen Hard Fast',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [1],
			noise: undefined,
			latency: 0.52,
			folder: './models',
			files: [
				'opencomic-ai-descreen-hard-compact.bin',
				'opencomic-ai-descreen-hard-compact.param',
			],
		},
		'opencomic-ai-descreen-hard-lite': {
			// name: 'OpenComic AI Descreen Hard Lite',
			name: 'OpenComic AI Descreen Hard Balanced',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_LITE,
			scales: [1],
			noise: undefined,
			latency: 3,
			folder: './models',
			files: [
				'opencomic-ai-descreen-hard-lite.bin',
				'opencomic-ai-descreen-hard-lite.param',
			],
		},
		'opencomic-ai-descreen-hard': {
			// name: 'OpenComic AI Descreen Hard',
			name: 'OpenComic AI Descreen Hard Quality',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN,
			scales: [1],
			noise: undefined,
			latency: 8.67,
			folder: './models',
			files: [
				'opencomic-ai-descreen-hard.bin',
				'opencomic-ai-descreen-hard.param',
			],
		},
		'1x_halftone_patch_060000_G': {
			name: 'Halftone Patch 060000 G',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN,
			scales: [1],
			noise: undefined,
			latency: 8.26,
			folder: './models',
			files: [
				'1x_halftone_patch_060000_G.bin',
				'1x_halftone_patch_060000_G.param',
			],
		},
		'1x_wtp_descreenton_compact': {
			name: 'WTP DescreenTon Compact',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [1],
			noise: undefined,
			latency: 0.51,
			folder: './models',
			files: [
				'1x_wtp_descreenton_compact.bin',
				'1x_wtp_descreenton_compact.param',
			],
		},
	},
	'artifact-removal': {
		'opencomic-ai-artifact-removal-fast-v4-preview': {
			name: 'OpenComic AI Artifact Removal Fast v4 Preview',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2_Multiscale_Fast,
			tileAlignment: 16,
			fp32: true, // Workaround for NVIDIA GPUs. TODO: Remove once FP16 Vulkan errors on NVIDIA GPUs are resolved: https://github.com/ollm/opencomic-ai-bin/issues/1 and https://github.com/ollm/OpenComic/issues/504#issuecomment-6582748039
			scales: [1],
			noise: undefined,
			latency: 0.5,
			folder: './models',
			files: [
				'opencomic-ai-artifact-removal-fast-v4-preview.bin',
				'opencomic-ai-artifact-removal-fast-v4-preview.param',
			],
		},
		'opencomic-ai-artifact-removal-balanced-v4-preview': {
			name: 'OpenComic AI Artifact Removal Balanced v4 Preview',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2_Multiscale,
			tileAlignment: 16,
			fp32: true, // Workaround for NVIDIA GPUs. TODO: Remove once FP16 Vulkan errors on NVIDIA GPUs are resolved: https://github.com/ollm/opencomic-ai-bin/issues/1 and https://github.com/ollm/OpenComic/issues/504#issuecomment-6582748039
			scales: [1],
			noise: undefined,
			latency: 2.97,
			folder: './models',
			files: [
				'opencomic-ai-artifact-removal-balanced-v4-preview.bin',
				'opencomic-ai-artifact-removal-balanced-v4-preview.param',
			],
		},
		'opencomic-ai-artifact-removal-balanced-v3-ps': {
			name: 'OpenComic AI Artifact Removal Balanced v3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2_PS,
			tileAlignment: 4,
			scales: [1],
			noise: undefined,
			latency: 0.5,
			folder: './models',
			files: [
				'opencomic-ai-artifact-removal-balanced-v3-ps.bin',
				'opencomic-ai-artifact-removal-balanced-v3-ps.param',
			],
		},
		'opencomic-ai-artifact-removal-quality-v3-ps': {
			name: 'OpenComic AI Artifact Removal Quality v3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2_PS_Quality,
			tileAlignment: 4,
			scales: [1],
			noise: undefined,
			latency: 2.97,
			folder: './models',
			files: [
				'opencomic-ai-artifact-removal-quality-v3-ps.bin',
				'opencomic-ai-artifact-removal-quality-v3-ps.param',
			],
		},
		'opencomic-ai-artifact-removal-compact-v2': {
			name: 'OpenComic AI Artifact Removal Fast v2',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [1],
			noise: undefined,
			latency: 0.5,
			folder: './models',
			files: [
				'opencomic-ai-artifact-removal-compact-v2.bin',
				'opencomic-ai-artifact-removal-compact-v2.param',
			],
		},
		'opencomic-ai-artifact-removal-lite-v2': {
			name: 'OpenComic AI Artifact Removal Balanced v2',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_LITE,
			scales: [1],
			noise: undefined,
			latency: 2.97,
			folder: './models',
			files: [
				'opencomic-ai-artifact-removal-lite-v2.bin',
				'opencomic-ai-artifact-removal-lite-v2.param',
			],
		},
		'opencomic-ai-artifact-removal-v2': {
			name: 'OpenComic AI Artifact Removal Quality v2',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN,
			scales: [1],
			noise: undefined,
			latency: 8.21,
			folder: './models',
			files: [
				'opencomic-ai-artifact-removal-v2.bin',
				'opencomic-ai-artifact-removal-v2.param',
			],
		},
		'opencomic-ai-artifact-removal-compact': {
			name: 'OpenComic AI Artifact Removal Fast',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.Compact,
			scales: [1],
			noise: undefined,
			latency: 0.5,
			folder: './models',
			files: [
				'opencomic-ai-artifact-removal-compact.bin',
				'opencomic-ai-artifact-removal-compact.param',
			],
		},
		'opencomic-ai-artifact-removal-lite': {
			name: 'OpenComic AI Artifact Removal Balanced',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_LITE,
			scales: [1],
			noise: undefined,
			latency: 2.97,
			folder: './models',
			files: [
				'opencomic-ai-artifact-removal-lite.bin',
				'opencomic-ai-artifact-removal-lite.param',
			],
		},
		'opencomic-ai-artifact-removal': {
			name: 'OpenComic AI Artifact Removal Quality',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN,
			scales: [1],
			noise: undefined,
			latency: 8.21,
			folder: './models',
			files: [
				'opencomic-ai-artifact-removal.bin',
				'opencomic-ai-artifact-removal.param',
			],
		},
		'1x_NMKD-Jaywreck3-Lite_320k': {
			name: 'NMKD Jaywreck3 Lite',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_LITE,
			scales: [1],
			noise: undefined,
			latency: 2.98,
			folder: './models',
			files: [
				'1x_NMKD-Jaywreck3-Lite_320k.bin',
				'1x_NMKD-Jaywreck3-Lite_320k.param',
			],
		},
		'1x_NMKD-Jaywreck3-Soft-Lite_320k': {
			name: 'NMKD Jaywreck3 Soft Lite',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN_LITE,
			scales: [1],
			noise: undefined,
			latency: 2.98,
			folder: './models',
			files: [
				'1x_NMKD-Jaywreck3-Soft-Lite_320k.bin',
				'1x_NMKD-Jaywreck3-Soft-Lite_320k.param',
			],
		},
		'1x-SaiyaJin-DeJpeg': {
			name: 'SaiyaJin DeJpeg',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN,
			scales: [1],
			noise: undefined,
			latency: 8.2,
			folder: './models',
			files: [
				'1x-SaiyaJin-DeJpeg.bin',
				'1x-SaiyaJin-DeJpeg.param',
			],
		},
		'1x_JPEGDestroyerV2_96000G': {
			name: 'JPEG Destroyer V2',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.ESRGAN,
			scales: [1],
			noise: undefined,
			latency: 8.22,
			folder: './models',
			files: [
				'1x_JPEGDestroyerV2_96000G.bin',
				'1x_JPEGDestroyerV2_96000G.param',
			],
		},
	},
	'descreen-mask': {
		'opencomic-ai-descreen-mask-fast-v3-256': {
			name: 'OpenComic AI Descreen Mask Fast v3',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2_Fast,
			scales: [1],
			noise: undefined,
			latency: 0,
			folder: './models',
			files: [
				'opencomic-ai-descreen-mask-fast-v3-256.bin',
				'opencomic-ai-descreen-mask-fast-v3-256.param',
			],
		},
		'opencomic-ai-descreen-mask-fast-v4': {
			name: 'OpenComic AI Descreen Mask Fast v4',
			upscaler: 'upscayl',
			tileSizeFromMem: tileMemoryProfiles.MoSRV2_Multiscale_Mask_Fast,
			tileAlignment: 16,
			fp32: true, // Workaround for NVIDIA GPUs. TODO: Remove once FP16 Vulkan errors on NVIDIA GPUs are resolved: https://github.com/ollm/opencomic-ai-bin/issues/1 and https://github.com/ollm/OpenComic/issues/504#issuecomment-6582748039
			scales: [1],
			noise: undefined,
			latency: 0,
			folder: './models',
			files: [
				'opencomic-ai-descreen-mask-fast-v4.bin',
				'opencomic-ai-descreen-mask-fast-v4.param',
			],
		},
	},
	panels: {
		'opencomic-ai-panels-fast-1024-channels-inverted-v4': {
			name: 'OpenComic AI Panels Fast 1024 Channels Inverted v4',
			upscaler: 'upscayl',
			tileSize: 1024,
			tileAlignment: 16,
			fp32: true, // Workaround for NVIDIA GPUs. TODO: Remove once FP16 Vulkan errors on NVIDIA GPUs are resolved: https://github.com/ollm/opencomic-ai-bin/issues/1 and https://github.com/ollm/OpenComic/issues/504#issuecomment-6582748039
			scales: [1],
			noise: undefined,
			latency: 0,
			folder: './models',
			files: [
				'opencomic-ai-panels-fast-1024-channels-inverted-v4.bin',
				'opencomic-ai-panels-fast-1024-channels-inverted-v4.param',
			],
		},
		'opencomic-ai-panels-fast-512-channels-inverted-259780': { // TODO: Test model
			name: 'OpenComic AI Panels Fast 512 Channels Inverted 259780',
			upscaler: 'upscayl',
			tileSize: 512,
			scales: [1],
			noise: undefined,
			latency: 0,
			folder: './models',
			files: [
				'opencomic-ai-panels-fast-512-channels-inverted-259780.bin',
				'opencomic-ai-panels-fast-512-channels-inverted-259780.param',
			],
		},
		'opencomic-ai-panels-fast-big-1024-channels-inverted-custom-arch-v2.1-20000': { // TODO: Test model
			name: 'OpenComic AI Panels Fast Big 1024 Channels Inverted Custom Arch v2.1',
			upscaler: 'upscayl',
			tileSize: 1024,
			tileAlignment: 16,
			scales: [1],
			noise: undefined,
			latency: 0,
			folder: './models',
			files: [
				'opencomic-ai-panels-fast-big-1024-channels-inverted-custom-arch-v2.1-20000.bin',
				'opencomic-ai-panels-fast-big-1024-channels-inverted-custom-arch-v2.1-20000.param',
			],
		},

		'opencomic-ai-panels-fast-big-1024-channels-inverted-custom-arch-v2.1-pass2-6000': { // TODO: Test model
			name: 'OpenComic AI Panels Fast Big 1024 Channels Inverted Custom Arch v2.1 Pass 2',
			upscaler: 'upscayl',
			tileSize: 1024,
			tileAlignment: 16,
			scales: [1],
			noise: undefined,
			latency: 0,
			folder: './models',
			files: [
				'opencomic-ai-panels-fast-big-1024-channels-inverted-custom-arch-v2.1-pass2-6000.bin',
				'opencomic-ai-panels-fast-big-1024-channels-inverted-custom-arch-v2.1-pass2-6000.param',
			],
		},
		'opencomic-ai-panels-fast-big-1024-channels-inverted-custom-arch-v2.1-pass3-6000': { // TODO: Test model
			name: 'OpenComic AI Panels Fast Big 1024 Channels Inverted Custom Arch v2.1',
			upscaler: 'upscayl',
			tileSize: 1024,
			tileAlignment: 16,
			scales: [1],
			noise: undefined,
			latency: 0,
			folder: './models',
			files: [
				'opencomic-ai-panels-fast-big-1024-channels-inverted-custom-arch-v2.1-pass3-6000.bin',
				'opencomic-ai-panels-fast-big-1024-channels-inverted-custom-arch-v2.1-pass3-6000.param',
			],
		},
	},
	custom: {
	}
};

const modelSpeed = (latency: number): Speed => {

	if(latency <= 1)
		return 'Very Fast';
	else if(latency <= 4)
		return 'Fast';
	else if(latency <= 7)
		return 'Medium';
	else if(latency <= 10)
		return 'Slow';
	else
		return 'Very Slow'; // Not used yet

}

let scalesModels: Record<string, number> = {};

const parseModels = (models: Record<string, ModelObject>, type: ModelType): Record<string, ModelObject> => {

	const parsedModels: Record<string, ModelObject> = {};

	for(const [key, model] of Object.entries(models))
	{
		parsedModels[key] = {
			key,
			type,
			...model,
			speed: modelSpeed(model.latency),
			supportCurrentPlatform: upscalers[model.upscaler].platforms[process.platform]?.[process.arch] ? true : false,
		};

		if(model.scaleFiles)
		{
			const scaleFiles: ScaleFiles = model.scaleFiles;

			for(const scale in scaleFiles)
			{
				const _model = scaleFiles[scale];

				if(typeof _model === 'object')
				{
					for(const noise in _model)
					{
						const __model = _model[noise];
						scalesModels[__model] = +scale;
					}
				}
				else
				{
					scalesModels[_model] = +scale;
				}
			}
		}
	}

	return parsedModels;
}

models = {
	upscale: parseModels(models.upscale, 'upscale'),
	descreen: parseModels(models.descreen, 'descreen'),
	'artifact-removal': parseModels(models['artifact-removal'], 'artifact-removal'),
	'descreen-mask': parseModels(models['descreen-mask'], 'descreen-mask'),
	panels: parseModels(models.panels, 'panels'),
	custom: parseModels(models.custom, 'custom'),
};

export type Model = keyof typeof models.upscale | keyof typeof models.descreen | keyof typeof models['artifact-removal'] | keyof typeof models['descreen-mask'] | keyof typeof models.panels | ModelCustom | keyof typeof scalesModels;
export type ModelUpscale = keyof typeof models.upscale;
export type ModelArtifactRemoval = keyof typeof models['artifact-removal'];
export type ModelMask = keyof typeof models['descreen-mask'];
export type ModelPanels = keyof typeof models.panels;
export type ModelCustom = string;

export interface OpenComicAIOptions {
	model?: Model;
	noise?: -1 | 0 | 1 | 2 | 3;
	scale?: number;
	iterations?: number;
	// format?: 'jpg' | 'png' | 'webp';
	tileSize?: number | 'auto';
	maxTileSize?: number;
	memorySafePercentage?: number;
	gpuId?: string;
	threads?: number;
	tta?: boolean;
	fp32?: boolean;
	keepBigHalftone?: OpenComicAIKeepBigHalftone;
}

export interface OpenComicAIUpscale extends Omit<OpenComicAIOptions, 'keepBigHalftone'> {
	model: ModelUpscale;
}

export interface OpenComicAIKeepBigHalftone extends Omit<OpenComicAIOptions, 'keepBigHalftone'> {
	model: ModelMask | 'auto';
	minSize?: number;
	minPixels?: number;
	artifactRemoval?: OpenComicAIArtifactRemoval;
}

export interface OpenComicAIArtifactRemoval extends Omit<OpenComicAIOptions, 'keepBigHalftone'> {
	model: ModelArtifactRemoval | 'auto';
}

export interface ImageLevelsOptions {
	dark: number;
	light: number;
	smoothness: number;
}

export interface OpenComicAIPanels extends Omit<OpenComicAIOptions, 'keepBigHalftone'> {
	model: ModelPanels | 'auto';
	minPixels?: number;
	keepAspectRatio?: boolean;
	imageLevels?: ImageLevelsOptions;
	upscale?: OpenComicAIUpscale; // TODO: Train a model specifically for this?
}

export interface Downloading {
	start?: () => void;
	progress?: (progress: number) => void;
	end?: () => void;
}

interface Spawn {
	data: (data: any) => void;
	error: (error: any) => void;
	close: (close: any) => void;
}

interface DaemonQueue {
	args: string[];
	spawn: Spawn;
}

interface Daemon {
	key: string;
	proc: ReturnType<typeof spawn>;
	lastUsed: number;
	queue: DaemonQueue[],
	processing: boolean;
	close: () => void;
	push: (args: string[], spawn: Spawn) => void;
}

const DEFAULT_MODEL: Model = 'opencomic-ai-upscale-fast-v3';
const DOWNLOADING_URL = 'https://raw.githubusercontent.com/ollm/opencomic-ai-models/d4b4d4e37c7733427a1a8b826d16394703f9a262/models/';

const DAEMON_UPSCALERS: Upscaler[] = ['upscayl'];

const modelsList: Model[] = [
	...Object.keys(models.upscale) as Model[],
	...Object.keys(models.descreen) as Model[],
	...Object.keys(models['artifact-removal']) as Model[],
	...Object.keys(models['descreen-mask']) as Model[],
	...Object.keys(models.panels) as Model[],
	...Object.keys(models.custom) as Model[],
];

const modelsTypeList: Record<ModelType, Model[]> = {
	upscale: Object.keys(models.upscale) as Model[],
	descreen: Object.keys(models.descreen) as Model[],
	'artifact-removal': Object.keys(models['artifact-removal']) as Model[],
	'descreen-mask': Object.keys(models['descreen-mask']) as Model[],
	panels: Object.keys(models.panels) as Model[],
	custom: Object.keys(models.custom) as Model[],
};

export default class OpenComicAI {

	public static models = models;
	public static modelsList = modelsList;
	public static modelsTypeList = modelsTypeList;
	public static modelsPath: string | undefined = undefined;
	public static __dirname = ___dirname;
	public static sharp: any = false;
	public static pipelineColourspace: string | false = false;
	public static tileMemoryProfiles = tileMemoryProfiles;

	private static daemons: Map<string, Daemon> = new Map();
	public static concurrentDaemons: number = 5;
	public static daemonIdleTimeout: number = 60000; // 60 seconds

	public static panels = panels;

	private static resolve = (path: string): string => {

		if(!p.isAbsolute(path))
		{
			if(typeof module !== 'undefined')
				path = p.resolve(module?.parent?.path ?? '', path);
			else
				path = p.resolve(import.meta?.dirname ?? '', path);
		}

		return p.normalize(path);

	}

	public static setModelsPath = (path: string): void => {

		path = OpenComicAI.resolve(path);

		if(!fs.existsSync(path))
			throw new Error(`Models path does not exist: ${path}`);

		OpenComicAI.modelsPath = path;

	}

	public static setCustomModel = (model: ModelObject): void => {

		model.custom = true;

		if(!model.key)
			throw new Error('Custom model must have a key');

		if(!model.type)
			throw new Error('Custom model must have a type');

		if(!model.name)
			throw new Error('Custom model must have a name');

		if(!model.upscaler)
			throw new Error('Custom model must have an upscaler');

		if(!upscalers[model.upscaler])
			throw new Error(`Unknown upscaler: ${model.upscaler}`);

		if(!model.scales || !model.scales.length)
			throw new Error('Custom model must have scales');

		if(!model.files || !model.files.length)
			throw new Error('Custom model must have files');

		OpenComicAI.models.custom[model.key] = {
			...model,
			key: model.key,
			speed: modelSpeed(model.latency),
			supportCurrentPlatform: upscalers[model.upscaler].platforms[process.platform]?.[process.arch] ? true : false,
		};

		if(!modelsList.includes(model.key))
			modelsList.push(model.key);

		if(!modelsTypeList.custom.includes(model.key))
			modelsTypeList.custom.push(model.key);

	}

	public static setDirname = (dirname: string): void => {

		OpenComicAI.__dirname = OpenComicAI.resolve(dirname);

	}

	public static setConcurrentDaemons = (count: number = 3): void => {

		OpenComicAI.concurrentDaemons = count;

	}

	public static setDaemonIdleTimeout = (timeout: number = 60000): void => {

		OpenComicAI.daemonIdleTimeout = timeout;

	}

	public static closeAllDaemons = (): void => {

		for(const daemon of OpenComicAI.daemons.values())
		{
			// daemon.proc.kill();
			daemon.close();
		}

		OpenComicAI.daemons.clear();

	}

	private static closeOldDaemons = (): void => {

		if(OpenComicAI.daemons.size <= OpenComicAI.concurrentDaemons)
			return;

		let daemons: Daemon[] = [...OpenComicAI.daemons.values()];
		daemons.sort((a, b) => a.lastUsed - b.lastUsed);

		const toClose = daemons.length - OpenComicAI.concurrentDaemons;
		let closed = 0;

		for(let i = 0, len = daemons.length; i < len; i++)
		{
			if(closed >= toClose)
				break;

			const daemon = daemons[i];

			if(!daemon.queue.length && !daemon.processing)
			{
				daemon.close();
				closed++;
			}
		}

	}

	public static setSharp = (sharp: any): void => {

		OpenComicAI.sharp = sharp;

	}

	public static keepIccProfile = (pipelineColourspace: string = 'rgb16'): void => {

		OpenComicAI.pipelineColourspace = pipelineColourspace;

	}

	public static model = (model: Model = DEFAULT_MODEL): ModelObject => {

		if(!modelsList.includes(model as Model))
			throw new Error(`Model not found: ${model}`);

		const _model = model as Model;
		const modelInfo = models.upscale[_model] || models.descreen[_model] || models['artifact-removal'][_model] || models['descreen-mask'][_model] || models.panels[_model] || models.custom[_model];
		const modelType = modelInfo.type as string;

		return {
			...modelInfo,
			path: modelInfo.modelsPath ? p.join(modelInfo.modelsPath, modelInfo.folder) : OpenComicAI.modelsPath ? p.join(OpenComicAI.modelsPath, modelType, modelInfo.folder) : p.join(modelType, modelInfo.folder),
		};
	}

	public static binary = (model: Model): string  =>  {

		if(!modelsList.includes(model as Model))
			throw new Error(`Model not found: ${model}`);

		const base = p.join(OpenComicAI.__dirname, '..');

		const upscaler = OpenComicAI.model(model as Model).upscaler;
		const result = upscalers[upscaler].platforms[process.platform]?.[process.arch] ?? upscalers[upscaler].platforms[process.platform]?.x64 ?? upscalers[upscaler].platforms.linux?.x64 ?? '';

		return p.join(base, result);

	}

	public static intermediateDest = (dest: string, key: string = ''): string => {

		const parsed = p.parse(dest);
		// return p.join(parsed.dir, `${key ? `${key}-` : ''}${crypto.randomUUID()}${parsed.ext}`);
		return p.join(parsed.dir, `${key ? `${key}-` : ''}${crypto.randomUUID()}.png`); // Force PNG for intermediate files to avoid lossy compression artifacts

	}

	private static download = async (fileUrl: string, destPath: string, downloading?: Downloading | false): Promise<void> => {

		const response = await fetch(fileUrl);

		if(response.ok)
		{
			const contentLength = response.headers.get('content-length');
			const len = contentLength ? parseInt(contentLength, 10) : 0;

			if(!response.body)
			{
				console.error('Response body is null', fileUrl);
				return;
			}

			const reader = response.body.getReader();
			const fileStream = fs.createWriteStream(destPath);

			let downloaded = 0;

			while(true)
			{
				const {done, value} = await reader.read();

				if(done)
					break;

				fileStream.write(value);
				downloaded += value.byteLength;

				if(downloading && downloading?.progress)
					downloading?.progress(downloaded / len);
			}

			if(downloading && downloading?.progress)
				downloading?.progress(1);

			let resolve;

			const promise = new Promise((_resolve) => {

				resolve = _resolve;

			});

			fileStream.end(resolve);

			await promise;
		}
		else
		{
			throw new Error(`Failed to download file: ${fileUrl}, status: ${response.status}`);
		}

	}

	private static _getModels = (steps: OpenComicAIOptions[], toGetModels: Map<string, string>): Map<string, string> => {

		for(const step of steps)
		{
			const modelInfo = OpenComicAI.model(step.model as Model || DEFAULT_MODEL);

			for(const file of modelInfo.files)
			{
				const filePath = p.join(modelInfo.path as string, file);

				if(!fs.existsSync(filePath) && !modelInfo.custom)
				{
					const base = new URL(`${modelInfo.type}/`, DOWNLOADING_URL);
					const folder = new URL(`${modelInfo.folder}/`, base);
					const fileUrl = new URL(file, folder).href;

					toGetModels.set(fileUrl, filePath);
				}
			}

			if(step.keepBigHalftone)
			{
				OpenComicAI._getModels([step.keepBigHalftone], toGetModels);
			}

			if('upscale' in step && step.upscale)
			{
				OpenComicAI._getModels([step.upscale], toGetModels);
			}

			if('artifactRemoval' in step && step.artifactRemoval)
			{
				OpenComicAI._getModels([step.artifactRemoval], toGetModels);
			}
		}

		return toGetModels;

	}

	public static getModels = async (steps: OpenComicAIOptions[], downloading?: Downloading | false): Promise<void> => {

		let toGetModels: Map<string, string> = new Map();
		toGetModels = OpenComicAI._getModels(steps, toGetModels);

		if(toGetModels.size > 0)
		{
			if(downloading && downloading.start)
				downloading.start();

			const entries = toGetModels.entries();
			const binNum = [...toGetModels.values()].reduce((accumulator, destPath) => {

				return accumulator + (destPath.endsWith('.bin') ? 1 : 0);

			}, 0);

			let index = -1;

			for(const [fileUrl, destPath] of entries)
			{
				const folder = p.dirname(destPath);

				if(!fs.existsSync(folder))
					await fsp.mkdir(folder, {recursive: true});

				let _downloading = {};

				if(destPath.endsWith('.bin'))
				{
					index++;

					_downloading = {
						progress: (progress: number) => {

							if(downloading && downloading.progress)
								downloading.progress(((index + progress) / binNum));

						}
					};
				}

				await OpenComicAI.download(fileUrl, destPath, _downloading);
			}

			if(downloading && downloading.end)
				downloading.end();
		}

	}

	public static pipeline = async (source: string, dest: string, steps: OpenComicAIOptions[], progress?: ((progress: number) => void) | false, downloading?: Downloading | false): Promise<string> => {

		if(!OpenComicAI.modelsPath)
			throw new Error('Models path is not set, use OpenComicAI.setModelsPath to set it before calling pipe.');

		await OpenComicAI.getModels(steps, downloading);

		const _source: string = source;

		const parsed = p.parse(dest);
		let prevIntermediateDest: string = '';

		if(!parsed.ext)
			throw new Error(`Invalid destination file format. Expected an image file with an extension (e.g. .png, .jpg, .webp), but got: "${dest}"`);

		const expandedSteps: OpenComicAIOptions[] = [];

		for(const step of steps)
		{
			const modelInfo = step.model ? OpenComicAI.model(step.model) : null;

			const scaleIterations = modelInfo?.scaleStrategy === 'iterative' && step.scale ? Math.ceil(Math.log2(step.scale)) : 1;
			const iterations = Math.max(1, Math.min(step.iterations ?? 1, 3));

			const totalIterations = scaleIterations * iterations;

			if(totalIterations > 1)
			{
				for(let i = 0; i < totalIterations; i++)
				{
					expandedSteps.push({...step});
				}
			}
			else
			{
				expandedSteps.push(step);
			}
		}

		for(let i = 0, len = expandedSteps.length; i < len; i++)
		{
			const step = expandedSteps[i];
			const intermediateDest = i < len - 1 ? OpenComicAI.intermediateDest(dest) : dest;

			const _progress = (p: number | undefined) => {

				if(!progress)
					return;

				const overallProgress = (i + (p ?? 0)) / len;
				progress(overallProgress);

			}

			if(progress)
				progress(i / len);

			await OpenComicAI.image(source, intermediateDest, step, _progress);

			if(step.keepBigHalftone && step.model && OpenComicAI.model(step.model).type === 'descreen')
				await keepBigHalftone.keep(source, intermediateDest, step.keepBigHalftone);

			if(prevIntermediateDest && fs.existsSync(prevIntermediateDest))
				await fsp.unlink(prevIntermediateDest);

			source = intermediateDest;
			prevIntermediateDest = OpenComicAI.resolve(intermediateDest);
		}

		if(OpenComicAI.sharp && OpenComicAI.pipelineColourspace)
		{
			// Read metadata (including ICC profile) from source image
			const srcMetadata = await OpenComicAI.sharp(_source).metadata();

			if(srcMetadata.icc)
			{
				const iccPath = p.join(p.dirname(dest), `${crypto.randomUUID()}.icc`);
				const iccImagePath = OpenComicAI.intermediateDest(dest);

				await fsp.writeFile(iccPath, srcMetadata.icc);

				// Apply ICC profile
				let sharp = await OpenComicAI.sharp(dest).pipelineColourspace(OpenComicAI.pipelineColourspace).withIccProfile(iccPath);

				sharp = OpenComicAI.configureOutputFormat(sharp, parsed.ext);
				await sharp.toFile(iccImagePath);

				// Replace dest with iccImagePath
				await fsp.unlink(dest);
				fs.renameSync(iccImagePath, dest);

				await fsp.unlink(iccPath);
			}
		}

		return source;

	}

	public static configureOutputFormat = (sharp: any, ext: string): any => {

		switch(ext.toLowerCase())
		{
			case '.jpg':
			case '.jpeg':
			case '.jpe':

				sharp = sharp.jpeg({quality: 100, force: true});

				break;

			case '.webp':

				sharp = sharp.webp({quality: 100, force: true});

				break;

			default:

				sharp = sharp.png({compressionLevel: 0, force: true});

				break;
		}

		return sharp;

	}

	public static preload = async (steps: OpenComicAIOptions[], downloading?: Downloading | false): Promise<void> => {

		await OpenComicAI.getModels(steps, downloading);

		const promises: Promise<void>[] = [];

		for(let i = 0, len = steps.length; i < len; i++)
		{
			const step = steps[i];

			if(!step.model)
				step.model = DEFAULT_MODEL;

			if(!modelsList.includes(step.model as Model))
				throw new Error(`Model not found: ${step.model}`);

			const binary = OpenComicAI.binary(step.model);
			const modelInfo = OpenComicAI.model(step.model);

			const args: string[] = OpenComicAI.args(step);
			args.unshift('-o', '');
			args.unshift('-i', '');

			if(DAEMON_UPSCALERS.includes(modelInfo.upscaler) && OpenComicAI.concurrentDaemons > 0)
				promises.push(OpenComicAI.spawnDaemon(binary, args, modelInfo));
		}

		await Promise.all(promises);

	}

	public static closest = (array: number[], target: number): number => {

		return array.reduce((prev, curr) => {
			return Math.abs(curr - target) < Math.abs(prev - target) ? curr : prev;
		});

	}

	private static args = (options: OpenComicAIOptions): string[] => {

		options = {...options};

		if(!options.model)
			options.model = DEFAULT_MODEL;

		if(!modelsList.includes(options.model as Model))
			throw new Error(`Model not found: ${options.model}`);

		const binary = OpenComicAI.binary(options.model);
		const modelInfo = OpenComicAI.model(options.model);

		const model = options.model;
		// const format = options.format ?? p.extname(source).slice(1);
		const threads: number | false = options.threads ? +options.threads : false;
		let noise: number | false = options.noise !== undefined ? +options.noise : false;
		let scale: number | false = options.scale ? +options.scale : false;
		let tileSize: string | false = options.tileSize?.toString() ?? false;
		let tileSizeFromMem: string | false = false;
		const maxTileSize: string | false = options.maxTileSize?.toString() ?? false;
		const memorySafePercentage: string | false = options.memorySafePercentage?.toString() ?? false;
		const gpuId: string | false = options.gpuId ?? false;
		const tta: boolean = !!options.tta;
		const fp32: boolean = !!options.fp32 || !!modelInfo?.fp32;

		// Model Info only options
		const tileAlignment: number | false = modelInfo.tileAlignment ? +modelInfo.tileAlignment : false;
		let tileProfile: string | false = false;

		if(noise !== false && !modelInfo?.noise?.includes(noise))
			noise = modelInfo?.noise ? OpenComicAI.closest(modelInfo.noise, noise) : false;

		if(scale && !modelInfo.scales.includes(scale))
			scale = OpenComicAI.closest(modelInfo.scales, scale);

		if(modelInfo.scaleStrategy === 'iterative' && scale && scale > 2)
			scale = Math.min(...modelInfo.scales);

		if(modelInfo.tileProfile)
		{
			if(typeof modelInfo.tileProfile === 'string')
				tileProfile = modelInfo.tileProfile;
			else if(typeof modelInfo.tileProfile === 'object' && scale && modelInfo.tileProfile[scale])
				tileProfile = modelInfo.tileProfile[scale];
		}

		if(!tileSize || tileSize === 'auto')
		{
			if(modelInfo.tileSizeFromMem)
			{
				tileSizeFromMem = typeof modelInfo.tileSizeFromMem === 'number' ? `128:${modelInfo.tileSizeFromMem}` : modelInfo.tileSizeFromMem;
				tileSize = false;
			}
			else if(modelInfo.tileSize)
			{
				tileSize = modelInfo.tileSize.toString();
			}
		}

		const args: string[] = [
			'-m', modelInfo?.path as string,
			// ...(format ? ['-f', format] : []),
			...(threads ? ['-j', `${threads}:${threads}:${threads}`] : []),
			...(scale ? ['-s', scale.toString()] : []),
			...(tileSize ? ['-t', tileSize] : []),
			...(tileSizeFromMem ? ['-y', tileSizeFromMem] : []),
			...(maxTileSize ? ['-k', maxTileSize] : []),
			...(memorySafePercentage ? ['-u', memorySafePercentage] : []),
			...(gpuId ? ['-g', gpuId] : []),
			...(tta ? ['-x'] : []),
			...(fp32 ? ['-p'] : []),
			...(tileAlignment ? ['-A', tileAlignment.toString()] : []),
			...(tileProfile ? ['--tile-profile', tileProfile] : []),
		];

		switch(modelInfo.upscaler)
		{
			case 'upscayl':

				let modelName: Model = model;
				let modelScale: string = Math.max(...modelInfo.scales).toString();

				if(modelInfo.scaleFiles)
				{
					if(!scale)
						scale = Math.max(...modelInfo.scales);

					const scaleFiles: ScaleFiles = modelInfo.scaleFiles;
					const _model = scaleFiles[scale];

					if(typeof _model === 'object')
					{
						if(noise === false)
							noise = Math.min(...(modelInfo.noise ?? [0]));

						modelName = _model[noise];
					}
					else
					{
						modelName = _model;
					}

					modelScale = scale.toString();
				}

				args.push('-n', modelName);
				args.push('-z', modelScale); // Set model scale, upscayl doesn't detect it correctly on Windows (This should be fixed now, see https://github.com/ollm/upscayl-ncnn/commit/fbffb8b9dcf95bbaca58c5542d3a4a7e48e244eb)

				break;
		}

		return args;

	}

	public static image = async (source: string, dest: string, options?: OpenComicAIOptions, progress?: ((progress: number) => void) | false): Promise<string> => {

		options = {...options};

		if(!options.model)
			options.model = DEFAULT_MODEL;

		if(!modelsList.includes(options.model as Model))
			throw new Error(`Model not found: ${options.model}`);

		const binary = OpenComicAI.binary(options.model);
		const modelInfo = OpenComicAI.model(options.model);

		source = OpenComicAI.resolve(source);
		dest = OpenComicAI.resolve(dest);

		const folder = p.dirname(dest);

		if(!fs.existsSync(folder))
			await fsp.mkdir(folder, {recursive: true});

		const args: string[] = OpenComicAI.args(options);
		args.unshift('-o', dest);
		args.unshift('-i', source);

		let result = '';

		// console.log(`Running command: ${binary} ${args.map(arg => arg.includes(' ') ? `"${arg}"` : arg).join(' ')}`);

		return new Promise<string>((resolve, reject) => {

			const _spawn = DAEMON_UPSCALERS.includes(modelInfo.upscaler) && OpenComicAI.concurrentDaemons > 0 ? OpenComicAI.spawnDaemon : OpenComicAI.spawn;

			_spawn(binary, args, modelInfo, {
				data: (data) => {

					data = data.toString();
					result += data;

					OpenComicAI.checkErrors(data, null, modelInfo);

					if(!progress)
						return;

					const match = data.match(/([\d\.\,]+)%/);

					if(match)
					{
						const percent = +(match[1].replace(',', '.'));
						const _progress = Math.min(Math.max(percent / 100, 0), 1);
						progress(_progress);
					}

				},
				error: (error) => {

					reject(error);

				},
				close: (code) => {

					if(code === 0)
					{
						resolve(dest);
						return;
					}

					const lines = result.split('\n').filter(line => line.trim() !== '');
					const lastLine = lines[lines.length - 1] || '';
					const lastLines = lines.slice(-20).join('\n');

					console.error(lastLines);
					reject(new Error(`Process exited with code ${code}: ${lastLine.trim()}.`));

				}
			});
		});
	}

	private static sendError = (spawn: Spawn | null, message: string) => {

		if(spawn)
			spawn.error(message);
		else
			throw new Error(message);

	}

	private static checkErrors = (data: string, spawn: Spawn | null, modelInfo: ModelObject) => {

		if(/fopen .*\.(?:param|bin) failed/.test(data))
		{
			OpenComicAI.sendError(spawn, `Failed to open model file, check if the file exists and is accessible. (Model: ${modelInfo.name})`);
		}

		if(/Error\:/.test(data))
		{
			const string = data.split('Error:')[1].trim();
			const lines = string.split('\n');

			const error = lines[0];
			const reason = lines[1] && /Reason\:/.test(lines[1]) ? lines[1].split('Reason:')[1].trim() : undefined;

			const message = error + (reason ? `, ${reason}` : '') + ` (Model: ${modelInfo.name})`;
			
			OpenComicAI.sendError(spawn, message);
		}

	}

	private static spawn = (binary: string, args: string[], modelInfo: ModelObject, {data, error, close}: Spawn): ReturnType<typeof spawn> => {

		const proc = spawn(binary, args);

		proc.stderr.on('data', data);
		proc.on('error', error);
		proc.on('close', close);

		return proc;

	}

	private static spawnDaemon = async (binary: string, args: string[], modelInfo: ModelObject, spawn?: Spawn): Promise<void> => {

		const singleFlags = ['-x', '-p'];
		const initFlags = ['-m', '-n', '-g', '-z', '-t', '-y', '-u', '-k', '-p', '-A', '--tile-profile'];

		const initArgs: string[] = [];
		const daemonArgs: string[] = [];

		for(let i = 0, len = args.length; i < len; i += 2)
		{
			const target = initFlags.includes(args[i]) ? initArgs : daemonArgs;

			if(singleFlags.includes(args[i]))
			{
				target.push(args[i]);
				i--;
			}
			else
			{
				target.push(args[i], args[i + 1]);
			}
		}

		const key: string = [binary, ...initArgs].join(' ');

		if(OpenComicAI.daemons.has(key))
		{
			const daemon = OpenComicAI.daemons.get(key) as Daemon;
			if(spawn) daemon.push(daemonArgs, spawn);
		}
		else
		{
			return new Promise<void>((resolve) => {

				const daemon: Daemon = OpenComicAI.daemon(key, binary, initArgs, modelInfo, resolve);
				if(spawn) daemon.push(daemonArgs, spawn);

			});
		}

		return;

	}

	private static daemon = (key: string, binary: string, args: string[], modelInfo: ModelObject, onReady?: () => void): Daemon => {

		let daemon: Daemon;

		args.push('-d');

		const queue: DaemonQueue[] = [];
		let modelLoaded = false;
		let idleTimer: NodeJS.Timeout;
		let currentSpawn: Spawn | null = null;

		// console.log(`Running command: ${binary} ${args.map(arg => arg.includes(' ') ? `"${arg}"` : arg).join(' ')}`);

		const proc = OpenComicAI.spawn(binary, args, modelInfo, {
			data: (data) => {

				data = data.toString();
				const ready = /Ready\>/.test(data);

				OpenComicAI.checkErrors(data, currentSpawn, modelInfo);

				if(ready && !modelLoaded && !currentSpawn) // First ready
				{
					modelLoaded = true;
					process();
					if(onReady) onReady();
				}
				else if(modelLoaded && currentSpawn)
				{
					currentSpawn.data(data);

					if(ready)
					{
						currentSpawn.close(0);
						currentSpawn = null;
						daemon.processing = false;
						process();
					}
				}

			},
			error: (error) => {

				if(currentSpawn)
					currentSpawn.error(error);

			},
			close: (code) => {

				if(currentSpawn)
					currentSpawn.close(code);

				OpenComicAI.daemons.delete(key);

			}
		});

		let closing = false;

		const close = () => {

			if(closing)
				return;

			OpenComicAI.daemons.delete(key);

			clearTimeout(idleTimer);
			proc.stdin!.write(`quit\n`);

			closing = true;

			// proc.stdin!.end();
			// proc.kill();

		}

		const process = () => {

			clearTimeout(idleTimer);

			if(currentSpawn || !modelLoaded)
				return;

			if(queue.length)
			{
				const item = queue.shift() as DaemonQueue;
				currentSpawn = item.spawn;
				daemon.processing = true;

				const args = item.args.map(function(arg) {

					if(arg.startsWith('-'))
						return arg;

					return `"${arg.replace(/"/g, '\\"')}"`;
				});

				proc.stdin!.write(`${args.join(' ')}\n`);
			}
			else
			{
				if(OpenComicAI.daemons.size > OpenComicAI.concurrentDaemons)
				{
					OpenComicAI.closeOldDaemons();
					return;
				}

				idleTimer = setTimeout(() => {

					close();

				}, OpenComicAI.daemonIdleTimeout);
			}

		}

		const push = (args: string[], spawn: Spawn) => {

			daemon.lastUsed = Date.now();
			daemon.queue.push({args, spawn});
			process();

		}

		daemon = {
			key,
			proc,
			lastUsed: Date.now(),
			close,
			processing: false,
			queue,
			push,
		};

		OpenComicAI.daemons.set(key, daemon);

		return daemon;

	}
}