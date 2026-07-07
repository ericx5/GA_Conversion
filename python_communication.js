// Python Communication Module
// Handles file upload and communication with Flask backend

class MaskPointsGraph {
    constructor(data, name, targetElementId) {
        this.canvas = document.createElement('canvas');
        this.canvas.width = 400;
        this.canvas.height = 300;
        this.createGraph(data, name, targetElementId);
    }
    createGraph(data, name, targetElementId) {
        
                // Get the target element to append the canvas to
                const figure = document.getElementById(targetElementId);
                if (!figure) {
                    console.error(`Target element '${targetElementId}' not found`);
                    return;
                }
                
                // Clear previous content
                figure.innerHTML = '';
                
                // Parse mask points into coordinates
                const pointStrings = data.mask_points.split(';');
                const points = pointStrings.map(pointStr => {
                    const [x, y] = pointStr.split(',').map(Number);
                    return {x, y};
                });

                // Set up canvas
                const canvas = this.canvas;
                canvas.style.border = '1px solid black';
                
                // Append canvas to the target element
                //figure.appendChild(canvas);

                const ctx = canvas.getContext('2d');
                
                // Find data ranges
                const xValues = points.map(p => p.x);
                const yValues = points.map(p => p.y);
                const xMin = Math.min(...xValues);
                const xMax = Math.max(...xValues);
                const yMin = Math.min(...yValues);
                const yMax = Math.max(...yValues);

                
                canvas.width = data.width;
                canvas.height = data.height;

                // Add padding
                const padding = 30;
                const graphWidth = canvas.width - 2 * padding;
                const graphHeight = canvas.height - 2 * padding;

                // Scale points to fit canvas
                const scaledPoints = points.map(p => ({
                    x: padding + (p.x - xMin) * graphWidth / (xMax - xMin),
                    y: canvas.height - padding - (p.y - yMin) * graphHeight / (yMax - yMin)
                }));

                // Draw axes
                ctx.beginPath();
                ctx.moveTo(padding, padding);
                ctx.lineTo(padding, canvas.height - padding);
                ctx.lineTo(canvas.width - padding, canvas.height - padding);
                ctx.stroke();

                // Add axis labels
                ctx.font = '12px Arial';
                ctx.fillStyle = 'black';
                ctx.fillText('X', graphWidth - 10, canvas.height - 5);
                ctx.save();
                ctx.translate(padding-5, canvas.height / 2);
                ctx.rotate(-Math.PI / 2);
                ctx.fillText('Z', 0, 0);
                ctx.restore();

                // Add graph title
                ctx.font = '16px Arial';
                ctx.fillStyle = 'black';
                ctx.textAlign = 'center';
                ctx.fillText(name, canvas.width / 2, 20);

                // Plot points and connect them
                ctx.beginPath();
                ctx.moveTo(scaledPoints[0].x, scaledPoints[0].y);
                for (let i = 1; i < scaledPoints.length; i++) {
                    ctx.lineTo(scaledPoints[i].x, scaledPoints[i].y);
                }
                ctx.strokeStyle = 'blue';
                ctx.stroke();

                // Add points
                scaledPoints.forEach(p => {
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, 3, 0, 2 * Math.PI);
                    ctx.fillStyle = 'red';
                    ctx.fill();
                });
                
                // Convert canvas to blob and add to pages
                canvas.toBlob((blob) => {
                    if (blob) {
                        addImageToPages('file', blob, data.width, data.height);
                    }
                }, 'image/png');
            }
}

class PythonCommunication {
    constructor() {
        // Backend URL: 127.0.0.1 for local dev; in production (GitHub Pages) point at your
        // HTTPS backend (e.g. a Cloudflare Tunnel). No code edit needed to switch: pass
        // ?backend=<https-url> once (it's remembered), or set window.BACKEND_URL in config.js.
        const backendParam = new URLSearchParams(location.search).get('backend');
        if (backendParam) localStorage.setItem('backendUrl', backendParam);
        this.backendUrl =
            localStorage.getItem('backendUrl') ||
            (typeof window !== 'undefined' && window.BACKEND_URL) ||
            'http://127.0.0.1:5000';
        this.initializeEventListeners();
        this.midsection_data = null;
        this.profile_data = null;
        this.topview_data = null;
        this.gaExtractionData = null;
		// Crop UI state
		this.cropEnabled = false;
		this.isDraggingCrop = false;
		this.cropStart = { x: 0, y: 0 };
		this.cropCurrent = { x: 0, y: 0 };
		this.overlayCanvas = null;
    }

    initializeEventListeners() {
        const fileForm = document.getElementById('fileForm_mid');
        if (fileForm) {
            fileForm.addEventListener('submit', (event) => this.handleFileUpload(event));
        }
        const fileForm2 = document.getElementById('fileForm_profile');
        if (fileForm2) {
            fileForm2.addEventListener('submit', (event) => this.handleFileUpload(event));
        }
        const fileForm3 = document.getElementById('fileForm_topview');
        if (fileForm3) {
            fileForm3.addEventListener('submit', (event) => this.handleFileUpload(event));
        }
        const fileForm4 = document.getElementById('fileForm_3d');
        if (fileForm4) {
            fileForm4.addEventListener('submit', (event) => this.handleFileUpload(event));
        }
        const fileForm5 = document.getElementById('Calculation');
        if (fileForm5) {
            fileForm5.addEventListener('click', () => {
                this.calculationButtonClicked();
            });
        }
        const fileForm6 = document.getElementById('fileForm_pdf');
        if (fileForm6) {
            fileForm6.addEventListener('submit', (event) => this.handleFileUpload(event));
        }

        // Preview file in Drawing Viewer as soon as it is selected
        ['fileInput_pdf', 'fileInput_mid', 'fileInput_profile', 'fileInput_topview'].forEach(id => {
            const input = document.getElementById(id);
            if (input) {
                input.addEventListener('change', (e) => {
                    const file = e.target.files[0];
                    if (file) this.previewFileInViewer(file);
                });
            }
        });

		// Use current canvas as Midsection/Profile
		const useMidBtn = document.getElementById('UseMidsection');
		if (useMidBtn) {
			useMidBtn.addEventListener('click', () => this.uploadCanvasAs('midsection'));
		}
		const useProfileBtn = document.getElementById('UseProfile');
		if (useProfileBtn) {
			useProfileBtn.addEventListener('click', () => this.uploadCanvasAs('profile'));
		}		
        const useTopBtn = document.getElementById('UseTop');
		if (useTopBtn) {
			useTopBtn.addEventListener('click', () => this.uploadCanvasAs('top'));
		}

		// Rectangle crop using existing checkbox and overlay container
		const enableSplit = document.getElementById('enableSplit');
		const dividerOverlay = document.getElementById('divider-overlay');
		if (enableSplit) {
			enableSplit.addEventListener('change', (e) => {
				this.cropEnabled = e.target.checked;
				if (dividerOverlay) dividerOverlay.style.display = this.cropEnabled ? 'block' : 'none';
				this.renderSelectionOverlay();
			});
		}
		if (dividerOverlay) {
			this.ensureOverlayCanvas();
			dividerOverlay.style.pointerEvents = 'auto';
			dividerOverlay.addEventListener('mousedown', (e) => this.onCropPointerDown(e));
			dividerOverlay.addEventListener('mousemove', (e) => this.onCropPointerMove(e));
			dividerOverlay.addEventListener('mouseup', () => this.onCropPointerUp());
			dividerOverlay.addEventListener('mouseleave', () => this.onCropPointerUp());
		}
    }

    handleFileUpload(event) {
        event.preventDefault();

        if (event.target.id === 'fileForm_mid') {

            const fileInput = document.getElementById('fileInput_mid');
            const file = fileInput.files[0];

            if (!file) {
                this.displayMessage('Please select a midsection drawing file.', 'error');
                return;
            }

            // Check if file is a JPG
            if (!this.isValidJPGFile(file)) {
                this.displayMessage('Please select a valid JPG file.', 'error');
                return;
            }

            this.uploadMidsectionFileToBackend(file);
        }
        if (event.target.id === 'fileForm_profile') {
            const fileInput = document.getElementById('fileInput_profile');
            const file = fileInput.files[0];

            if (!file) {
                this.displayMessage('Please select a profile drawing file.', 'error');
                return;
            }

            if (!this.isValidJPGFile(file)) {
                this.displayMessage('Please select a valid JPG file.', 'error');
                return;
            }

            this.uploadProfileFileToBackend(file);
        }
        if (event.target.id === 'fileForm_topview') {
            const fileInput = document.getElementById('fileInput_topview');
            const file = fileInput.files[0];
            if (!file) {
                this.displayMessage('Please select a topview drawing file.', 'error');
                return;
            }
            if (!this.isValidJPGFile(file)) {
                this.displayMessage('Please select a valid JPG file.', 'error');
                return;
            }
            this.uploadTopViewFileToBackend(file);
        }
        if (event.target.id === 'fileForm_3d') {
            const figureEl = document.getElementById('figure');
            if (figureEl) figureEl.style.display = 'block';
            this.upload3DModelFileToBackend();
        }
        if (event.target.id === 'fileForm_pdf') {

            const fileInput = document.getElementById('fileInput_pdf');
            const file = fileInput.files[0];

            if (!file) {
                this.displayMessage('Please select a GA drawing file.', 'error');
                return;
            }
            //this.splitFileToSections(file);

            this.uploadPDFFileToBackend(file);
        }

    }

    previewFileInViewer(file) {
        const canvas = document.getElementById('the-canvas');
        if (!canvas) return;

        const url = URL.createObjectURL(file);

        if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
            if (typeof window.runPDFViewer === 'function') {
                window.runPDFViewer(url);
            }
        } else {
            const img = new Image();
            img.onload = () => {
                const maxW = (canvas.parentElement && canvas.parentElement.clientWidth) || 900;
                const ratio = Math.min(1, maxW / img.width);
                canvas.width  = Math.round(img.width  * ratio);
                canvas.height = Math.round(img.height * ratio);
                const ctx = canvas.getContext('2d');
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                URL.revokeObjectURL(url);
                // Update page counter to show this as page 1/1
                const pageNum   = document.getElementById('page_num');
                const pageCount = document.getElementById('page_count');
                if (pageNum)   pageNum.textContent   = '1';
                if (pageCount) pageCount.textContent = '1';
            };
            img.src = url;
        }
    }

    isValidJPGFile(file) {
        return file.type.match('image/jpeg') || 
               file.name.toLowerCase().endsWith('.jpg') || 
               file.name.toLowerCase().endsWith('.jpeg');
    }

    isPDFFile(file) {
        if (!file) return false;
        const lowerName = (file.name || '').toLowerCase();
        return file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    }

    async getPdfJsLib() {
        if (window.pdfjsLib) {
            return window.pdfjsLib;
        }
        try {
            const module = await import('./lib/pdf/pdf.mjs');
            if (module) {
                window.pdfjsLib = module;
                return module;
            }
        } catch (error) {
            console.warn('Failed to dynamically import pdf.mjs:', error);
        }
        return null;
    }

    async convertPdfFirstPageToImageFile(file) {
        if (!this.isPDFFile(file)) {
            return file;
        }
        const pdfjsLib = await this.getPdfJsLib();
        if (!pdfjsLib) {
            throw new Error('pdfjsLib is not available to process PDF uploads.');
        }

        const arrayBuffer = await file.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
        const pdfDoc = await loadingTask.promise;
        const page = await pdfDoc.getPage(1);
        const viewport = page.getViewport({ scale: 1.5 });

        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d');
        await page.render({
            canvasContext: ctx,
            viewport: viewport
        }).promise;

        const jpegBlob = await new Promise((resolve, reject) => {
            canvas.toBlob((blob) => {
                if (blob) {
                    resolve(blob);
                } else {
                    reject(new Error('Failed to convert PDF page to image blob.'));
                }
            }, 'image/jpeg', 0.92);
        });

        const baseName = (file.name || 'ga_drawing.pdf').replace(/\.pdf$/i, '');
        return new File([jpegBlob], `${baseName}_page1.jpg`, { type: 'image/jpeg' });
    }

    displayUploadedFileOnCanvas(file) {
        if (this.isPDFFile(file)) {
            const url = URL.createObjectURL(file);
            if (typeof window.runPDFViewer === 'function') {
                window.runPDFViewer(url);
                return;
            }
            this.displayMessage('PDF viewer is not initialized yet. Please reload the page and try again.', 'error');
            return;
        }
        this.updateCanvasWithImage(file);
    }

    async calculationButtonClicked() {
        console.log('Calculation button clicked');
        
        // Calculate LWL from the blocks data
        let lwl = this.calculateLWL();
        
        // Create FormData with LWL value
        const formData = new FormData();
        formData.append('lwl', lwl);
        
        console.log('Sending LWL value to backend:', lwl);
        
        const response = await fetch(`${this.backendUrl}/api/calculation`, {
            method: 'POST',
            body: formData
        });

        console.log('Response status:', response.status);
        console.log('Response headers:', response.headers);

        if (!response.ok) {
            // Try to get error details from response
            let errorMessage = `HTTP error! status: ${response.status}`;
            try {
                const errorData = await response.text();
                console.log('Error response body:', errorData);
                
                // Try to parse as JSON for better error message
                try {
                    const errorJson = JSON.parse(errorData);
                    if (errorJson.message) {
                        errorMessage = errorJson.message;
                    }
                } catch (e) {
                    errorMessage += ` - ${errorData}`;
                }
            } catch (e) {
                console.log('Could not read error response body');
            }
            
            this.displayMessage(`Backend error: ${errorMessage}`, 'error');
            return;
        }

        const data = await response.json();
        console.log('Success response:', data);
        this.displayMessage('Calculation completed successfully with LWL: ' + lwl, 'success');
    }
    
    calculateLWL() {
        try {
            // Get startBlocks and endBlocks from global scope
            const startBlocks = window.startBlocks || [];
            const endBlocks = window.endBlocks || [];
            
            let minX = Infinity;
            let maxX = -Infinity;
            
            // Check all start blocks
            startBlocks.forEach(block => {
                if (block.target) {
                    minX = Math.min(minX, block.target.min_x, block.target.position.x);
                    maxX = Math.max(maxX, block.target.max_x, block.target.position.x);
                }
            });
            
            // Check all end blocks
            endBlocks.forEach(block => {
                if (block.target) {
                    minX = Math.min(minX, block.target.min_x, block.target.position.x);
                    maxX = Math.max(maxX, block.target.max_x, block.target.position.x);
                }
            });
            
            // Calculate LWL as the difference between max and min X coordinates
            const lwl = maxX - minX;
            
            console.log('Calculated LWL:', lwl, 'from X range:', minX, 'to', maxX);
            
            // Return a reasonable default if no blocks found
            return isFinite(lwl) && lwl > 0 ? lwl : 150;
            
        } catch (error) {
            console.error('Error calculating LWL:', error);
            return 150; // Default fallback value
        }
    }
    

	async splitFileToSections(file) {
		try {
			const isPDF = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf') || file.name.toLowerCase().endsWith('.PDF');
			if (isPDF) {
				const url = URL.createObjectURL(file);
				if (typeof window.runPDFViewer === 'function') {
					window.runPDFViewer(url);
				} else if (typeof window['pdfjsLib'] !== 'undefined') {
					await this.renderPdfFirstPageToCanvas(file);
				} else {
					this.displayMessage('PDF viewer not available; showing as image if possible.', 'error');
				}
			} else {
				this.updateCanvasWithImage(file);
			}
			// Enable crop mode by default after load
			const enableSplit = document.getElementById('enableSplit');
			if (enableSplit) {
				enableSplit.checked = true;
				this.cropEnabled = true;
				const dividerOverlay = document.getElementById('divider-overlay');
				if (dividerOverlay) dividerOverlay.style.display = 'block';
				this.renderSelectionOverlay();
			}
		} catch (e) {
			console.error('splitFileToSections error:', e);
		}
	}

	uploadCanvasAs(target) {
		try {
			const canvas = document.getElementById('the-canvas');
			if (!canvas || canvas.width === 0 || canvas.height === 0) {
				this.displayMessage('Canvas is empty.', 'error');
				return;
			}
			canvas.toBlob(async (blob) => {
				if (!blob) {
					this.displayMessage('Failed to read canvas.', 'error');
					return;
				}
				// Convert Blob to File-like for backend (use JPEG to satisfy JPG validation)
				const jpegBlob = blob.type === 'image/jpeg' ? blob : await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.92));
				const file = new File([jpegBlob], 'canvas.jpg', { type: 'image/jpeg' });
				if (target === 'midsection') {
					const fileInput = document.getElementById('fileInput_mid');
					if (fileInput) {
						const dt = new DataTransfer();
						dt.items.add(file);
						fileInput.files = dt.files;
					}
					await this.uploadMidsectionFileToBackend(file);
				} else if (target === 'profile') {
					const fileInput = document.getElementById('fileInput_profile');
					if (fileInput) {
						const dt = new DataTransfer();
						dt.items.add(file);
						fileInput.files = dt.files;
					}
					await this.uploadProfileFileToBackend(file);
				}
                else if (target === 'top') {
                    const fileInput = document.getElementById('fileInput_top');
                    if (fileInput) {
                        const dt = new DataTransfer();
                        dt.items.add(file);
                        fileInput.files = dt.files;
                    }
                    await this.uploadTopViewFileToBackend(file);
                }
			}, 'image/jpeg', 0.92);
		} catch (e) {
			console.error('uploadCanvasAs error:', e);
			this.displayMessage('Failed to upload canvas.', 'error');
		}
	}

	ensureOverlayCanvas() {
		const overlay = document.getElementById('divider-overlay');
		const baseCanvas = document.getElementById('the-canvas');
		if (!overlay || !baseCanvas) return;
		if (!this.overlayCanvas) {
			this.overlayCanvas = document.createElement('canvas');
			this.overlayCanvas.style.width = '100%';
			this.overlayCanvas.style.height = '100%';
			this.overlayCanvas.style.display = 'block';
			overlay.innerHTML = '';
			overlay.appendChild(this.overlayCanvas);
		}
		const rect = baseCanvas.getBoundingClientRect();
		this.overlayCanvas.width = rect.width;
		this.overlayCanvas.height = rect.height;
	}

	renderSelectionOverlay() {
		if (!this.cropEnabled || !this.overlayCanvas) return;
		const ctx = this.overlayCanvas.getContext('2d');
		const w = this.overlayCanvas.width;
		const h = this.overlayCanvas.height;
		ctx.clearRect(0, 0, w, h);
		if (!this.isDraggingCrop) return;
		const x0 = Math.min(this.cropStart.x, this.cropCurrent.x) * w;
		const y0 = Math.min(this.cropStart.y, this.cropCurrent.y) * h;
		const x1 = Math.max(this.cropStart.x, this.cropCurrent.x) * w;
		const y1 = Math.max(this.cropStart.y, this.cropCurrent.y) * h;
		ctx.save();
		ctx.fillStyle = 'rgba(0,0,0,0.15)';
		ctx.fillRect(0, 0, w, h);
		ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
		ctx.strokeStyle = '#ff5252';
		ctx.lineWidth = 2;
		ctx.strokeRect(x0 + 0.5, y0 + 0.5, (x1 - x0) - 1, (y1 - y0) - 1);
		ctx.restore();
	}

	onCropPointerDown(e) {
		if (!this.cropEnabled) return;
		this.ensureOverlayCanvas();
		const overlay = document.getElementById('divider-overlay');
		const rect = overlay.getBoundingClientRect();
		this.isDraggingCrop = true;
		this.cropStart = { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
		this.cropCurrent = { ...this.cropStart };
		this.renderSelectionOverlay();
	}

	onCropPointerMove(e) {
		if (!this.cropEnabled || !this.isDraggingCrop) return;
		const overlay = document.getElementById('divider-overlay');
		const rect = overlay.getBoundingClientRect();
		this.cropCurrent = { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
		// Clamp
		this.cropCurrent.x = Math.max(0, Math.min(1, this.cropCurrent.x));
		this.cropCurrent.y = Math.max(0, Math.min(1, this.cropCurrent.y));
		this.renderSelectionOverlay();
	}

	onCropPointerUp() {
		if (!this.isDraggingCrop) return;
		this.isDraggingCrop = false;
		this.renderSelectionOverlay();
		this.cropSelection();
	}

	cropSelection() {
		try {
			const baseCanvas = document.getElementById('the-canvas');
			if (!baseCanvas) return;
			const w = baseCanvas.width;
			const h = baseCanvas.height;
            console.log(baseCanvas);
			const x0n = Math.max(0, Math.min(1, Math.min(this.cropStart.x, this.cropCurrent.x)));
			const y0n = Math.max(0, Math.min(1, Math.min(this.cropStart.y, this.cropCurrent.y)));
			const x1n = Math.max(0, Math.min(1, Math.max(this.cropStart.x, this.cropCurrent.x)));
			const y1n = Math.max(0, Math.min(1, Math.max(this.cropStart.y, this.cropCurrent.y)));

			// Map normalized overlay coords -> screen pixels -> canvas pixels
			const overlayEl = document.getElementById('divider-overlay');
			const overlayRect = overlayEl ? overlayEl.getBoundingClientRect() : baseCanvas.getBoundingClientRect();
			const canvasRect = baseCanvas.getBoundingClientRect();
			const scaleX = w / canvasRect.width;
			const scaleY = h / canvasRect.height;

			const startScreenX = overlayRect.left + x0n * overlayRect.width;
			const startScreenY = overlayRect.top + y0n * overlayRect.height;
			const endScreenX = overlayRect.left + x1n * overlayRect.width;
			const endScreenY = overlayRect.top + y1n * overlayRect.height;

			// Convert to canvas-local display pixels
			const startCanvasDisplayX = startScreenX - canvasRect.left;
			const startCanvasDisplayY = startScreenY - canvasRect.top;
			const endCanvasDisplayX = endScreenX - canvasRect.left;
			const endCanvasDisplayY = endScreenY - canvasRect.top;

			// Finally convert to canvas pixel coordinates (backing store)
			var sx = Math.round(startCanvasDisplayX * scaleX);
			var sy = Math.round(startCanvasDisplayY * scaleY);
			var sw = Math.max(1, Math.round((endCanvasDisplayX - startCanvasDisplayX) * scaleX));
			var sh = Math.max(1, Math.round((endCanvasDisplayY - startCanvasDisplayY) * scaleY));
			// Ignore tiny selections
			if (sw < 4 || sh < 4) return;

			const out = document.createElement('canvas');
			out.width = sw;
			out.height = sh;
			out.getContext('2d').drawImage(baseCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
			out.toBlob((blob) => {
				if (blob && typeof addImageToPages === 'function') {
					addImageToPages('file', blob, out.width, out.height);
				}
			}, 'image/png');
			this.displayMessage('Cropped section created.', 'success');
		} catch (err) {
			console.error('cropSelection error:', err);
			this.displayMessage('Failed to crop selection', 'error');
		}
	}

    async uploadPDFFileToBackend(file) {
        try {
            const uploadFile = this.isPDFFile(file)
                ? await this.convertPdfFirstPageToImageFile(file)
                : file;
            const formData = new FormData();
            formData.append('file', uploadFile);
            if (this.isPDFFile(file)) {
                formData.append('original_filename', file.name);
                formData.append('original_type', 'application/pdf');
            }

            console.log('Uploading file:', uploadFile.name, 'Size:', uploadFile.size, 'bytes');

            const response = await fetch(`${this.backendUrl}/api/upload_pdf`, {
                method: 'POST',
                body: formData
            });

            console.log('Response:', response);
            console.log('Response status:', response.status);
            console.log('Response headers:', response.headers);

            if (!response.ok) {
                // Try to get error details from response
                let errorMessage = `HTTP error! status: ${response.status}`;
                try {
                    const errorData = await response.text();
                    console.log('Error response body:', errorData);
                    
                    // Try to parse as JSON for better error message
                    try {
                        const errorJson = JSON.parse(errorData);
                        if (errorJson.message) {
                            errorMessage = errorJson.message;
                        }
                    } catch (e) {
                        errorMessage += ` - ${errorData}`;
                    }
                } catch (e) {
                    console.log('Could not read error response body');
                }
                
                // If backend fails, still show the image on canvas
                console.log('Backend failed, but displaying image on canvas anyway');
                this.displayUploadedFileOnCanvas(file);
                this.displayMessage(`Backend error: ${errorMessage}. Image displayed on canvas.`, 'error');
                return;
            }

            const data = await response.json();
            console.log('Success response:', data);
            this.gaExtractionData = data;
            this.displayImageInfo(data);

            const viewDataMap = { section: 'midsection_data', profile: 'profile_data', top: 'topview_data' };
            const viewKeys = data.mask_images ? Object.keys(data.mask_images) : Object.keys(viewDataMap);
            for (const key of viewKeys) {
                const prop = viewDataMap[key];
                if (prop && data[key] !== undefined) {
                    this[prop] = {
                        mask_points: data[key],
                        width: data.width,
                        height: data.height,
                        mask_width: data.details?.[key]?.mask_width,
                        mask_height: data.details?.[key]?.mask_height,
                    };
                }
            }

            if (data.mask_images) {
                this.displayPDFMaskImages(data.mask_images);
            } else if (data.mask_png_data) {
                this.updateCanvasWithBase64PNG(data.mask_png_data);
            } else {
                this.updateCanvasWithImage(uploadFile, (canvas, displayW, displayH) => {
                    if (data.points && data.width && data.height) {
                        this.drawSegmentationPoints(canvas, data.points, data.width, data.height, displayW, displayH);
                    }
                });
            }
            
        } catch (error) {
            console.error('Error details:', error);
            
            // Even if backend fails, try to display the image
            try {
                this.displayUploadedFileOnCanvas(file);
                this.displayMessage('Backend connection failed, but image is displayed on canvas. File size: ' + (file.size / 1024).toFixed(2) + ' KB', 'error');
            } catch (canvasError) {
                console.error('Canvas update also failed:', canvasError);
                this.displayMessage('Error processing image: ' + error.message, 'error');
            }
            
            // Check if backend is running
            this.checkBackendStatus();
        }
    }


    async upload3DModelFileToBackend() {
        try {
            // Get data from both midsection and profile forms
            const midsectionData = this.midsection_data;
            const profileData = this.profile_data;
            const topviewData = this.topview_data;
            if (!midsectionData || !profileData || !topviewData) {
                this.displayMessage('Please upload every midsection, profile and topview images before generating 3D model.', 'error');
                return;
            }
            
            // Create combined data object for 3D model generation
            const combinedData = {
                midsection: midsectionData,
                profile: profileData,
                topview: topviewData
            };
            
            console.log('Combined data for 3D model:', combinedData);

            // --- Build offset table from mask points ---
            const N_STATIONS   = 20;
            const N_WATERLINES = 20;

            const _parsePts = str => !str ? [] : str.split(';').filter(Boolean).map(s => {
                const [x, y] = s.split(',').map(Number);
                return { x, y };
            });
            const _bounds = pts => {
                let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
                for (const p of pts) {
                    if (p.x < xMin) xMin = p.x; if (p.x > xMax) xMax = p.x;
                    if (p.y < yMin) yMin = p.y; if (p.y > yMax) yMax = p.y;
                }
                return { xMin, xMax, yMin, yMax };
            };

            const profilePts    = _parsePts(combinedData.profile.mask_points);
            const topviewPts    = _parsePts(combinedData.topview.mask_points);
            const midsectionPts = _parsePts(combinedData.midsection.mask_points);

            const profB = _bounds(profilePts);
            const topB  = _bounds(topviewPts);
            const midB  = _bounds(midsectionPts);

            const shipLength   = (profB.xMax - profB.xMin) || 1;
            const shipDraft    = (midB.yMax  - midB.yMin)  || 1;
            const shipHalfBeam = (midB.xMax  - midB.xMin) / 2 || 1;

            // Evenly-spaced station X positions (0 → shipLength)
            const stations_init   = Array.from({ length: N_STATIONS },
                (_, i) => (i / (N_STATIONS - 1)) * shipLength);

            // Evenly-spaced waterline Z heights (0 = keel → shipDraft = deck)
            const waterlines_init = Array.from({ length: N_WATERLINES },
                (_, j) => (j / (N_WATERLINES - 1)) * shipDraft);

            // Step 1: Topview → (x, y) hull points, normalized to ship units.
            // x = longitudinal from bow; y = half-breadth from centerline.
            const topCenterY  = (topB.yMin + topB.yMax) / 2;
            const topHalfBeam = (topB.yMax - topB.yMin) / 2 || 1;
            const topXRange   = (topB.xMax - topB.xMin) || 1;
            const topXY = topviewPts.map(p => ({
                x: (p.x - topB.xMin) / topXRange * shipLength,
                y: Math.abs(p.y - topCenterY) / topHalfBeam * shipHalfBeam
            }));


            // Step 2: Divide profilePts into N_WATERLINES bins by Y, find xMax-xMin per bin
            const profYRange = (profB.yMax - profB.yMin) || 1;
            const lengthForWaterlines = waterlines_init.map((_, i) => {
                const binStart = profB.yMin + (i / N_WATERLINES) * profYRange;
                const binEnd   = profB.yMin + ((i + 1) / N_WATERLINES) * profYRange;
                const pts = profilePts.filter(p => p.y >= binStart && (i === N_WATERLINES - 1 ? p.y <= profB.yMax : p.y < binEnd));
                if (!pts.length) return 0;
                const xMin = Math.min(...pts.map(p => p.x));
                const xMax = Math.max(...pts.map(p => p.x));
                return (xMax - xMin) / 2;
            });

            // Step 2.5: Divide midsectionPts into N_WATERLINES bins by Y, find xMax-xMin per bin
            const midYRange = (midB.yMax - midB.yMin) || 1;
            const halfBreadths_init = waterlines_init.map((_, i) => {
                const binStart = midB.yMin + (i / N_WATERLINES) * midYRange;
                const binEnd   = midB.yMin + ((i + 1) / N_WATERLINES) * midYRange;
                const pts = midsectionPts.filter(p => p.y >= binStart && (i === N_WATERLINES - 1 ? p.y <= midB.yMax : p.y < binEnd));
                if (!pts.length) return 0;
                const xMin = Math.min(...pts.map(p => p.x));
                const xMax = Math.max(...pts.map(p => p.x));
                return (xMax - xMin) / 2;
            });


            const maxLength      = Math.max(...lengthForWaterlines) || 1;
            const maxHalfBreadth = Math.max(...halfBreadths_init)   || 1;

            //Step 3: Change values of topview points to the length for each waterline
            var offsetTable = [];
            for (let i = 0; i < waterlines_init.length; i++) {
                if (halfBreadths_init[i] === 0 || lengthForWaterlines[i] === 0) continue;
                for (let j = 0; j < topviewPts.length; j++) {
                    const y = topXY[j].y * halfBreadths_init[i] / maxHalfBreadth;
                    if (Math.abs(y) <= 0.1) continue;
                    offsetTable.push({
                        x: topXY[j].x * lengthForWaterlines[i] / maxLength,
                        y,
                        z: waterlines_init[i]
                    });
                }
            }

            //Step 4: Eliminate points from profile view
            //Check the points' x,y poisition with profile pts. If there is no matching points with certain margin, delete it from the offsetTable.
            const marginX = (profB.xMax - profB.xMin) / N_STATIONS * 1.0;
            const marginY = (profB.yMax - profB.yMin) / N_WATERLINES * 1.0;

            console.log("marginX :", marginX)
            console.log("marginY :", marginX)

            offsetTable = offsetTable.filter(pt => {
                const profX = profB.xMin + (pt.x / shipLength) * (profB.xMax - profB.xMin);
                const profY = profB.yMax - (pt.z / shipDraft)  * (profB.yMax - profB.yMin);
                return profilePts.some(p => Math.abs(p.x - profX) <= marginX && Math.abs(p.y - profY) <= marginY);
            });

            // Step 5: Mirror port side to starboard to form full hull
            const starboardPts = offsetTable.map(pt => ({ x: pt.x, y: -pt.y, z: pt.z }));
            const fullHullTable = [...offsetTable, ...starboardPts];

            // Step 6: Block coefficient CB = V / (L × B × T)
            // Divide offsetTable into waterline slices; per slice use xMin/xMax/yMax bounding box,
            // then integrate over z with the trapezoidal rule.
            const wlGroups = new Map();
            for (const pt of offsetTable) {
                if (!wlGroups.has(pt.z)) wlGroups.set(pt.z, []);
                wlGroups.get(pt.z).push(pt);
            }
            const zVals = [...wlGroups.keys()].sort((a, b) => a - b);

            const sliceArea = zVals.map(z => {
                const pts = wlGroups.get(z);
                const xMin = Math.min(...pts.map(p => p.x));
                const xMax = Math.max(...pts.map(p => p.x));
                const yMax = Math.max(...pts.map(p => p.y));
                return (xMax - xMin) * 2 * yMax; // full-hull bounding-box area at this waterline
            });

            let volume = 0;
            for (let j = 0; j < zVals.length - 1; j++) {
                const dz = zVals[j + 1] - zVals[j];
                volume += (sliceArea[j] + sliceArea[j + 1]) / 2 * dz;
            }

            const xVals = [...new Set(offsetTable.map(p => p.x))].sort((a, b) => a - b);
            const L  = (xVals.at(-1) - xVals[0]) || 1;
            const B  = 2 * Math.max(...offsetTable.map(p => p.y));
            const T  = (zVals.at(-1) - zVals[0]) || 1;
            const CB = volume / (L * B * T);
            console.log(`CB=${CB.toFixed(4)}, V=${volume.toFixed(2)}, L=${L.toFixed(2)}, B=${B.toFixed(2)}, T=${T.toFixed(2)}`);

            this.makeModelFromOffsetTable(fullHullTable);
            //this.callInput3DModels(combinedData.midsection.width, combinedData.midsection.height, combinedData.profile.height, combinedData.midsection.mask_points, combinedData.profile.mask_points, combinedData.topview.mask_points);
            
            this.displayMessage(`3D model ready — Block coefficient CB = ${CB.toFixed(3)}`, 'success');

            
        } catch (error) {
            console.error('Error in 3D model generation:', error);
            this.displayMessage('Error generating 3D model: ' + error.message, 'error');
            
            // Check if backend is running
            this.checkBackendStatus();
        }
    }


    async uploadMidsectionFileToBackend(file) {
        try {
            const formData = new FormData();
            formData.append('file', file);

            console.log('Uploading file:', file.name, 'Size:', file.size, 'bytes');

            const response = await fetch(`${this.backendUrl}/api/upload_midsection`, {
                method: 'POST',
                body: formData
            });

            console.log('Response status:', response.status);
            console.log('Response headers:', response.headers);

            if (!response.ok) {
                // Try to get error details from response
                let errorMessage = `HTTP error! status: ${response.status}`;
                try {
                    const errorData = await response.text();
                    console.log('Error response body:', errorData);
                    
                    // Try to parse as JSON for better error message
                    try {
                        const errorJson = JSON.parse(errorData);
                        if (errorJson.message) {
                            errorMessage = errorJson.message;
                        }
                    } catch (e) {
                        errorMessage += ` - ${errorData}`;
                    }
                } catch (e) {
                    console.log('Could not read error response body');
                }
                
                // If backend fails, still show the image on canvas
                console.log('Backend failed, but displaying image on canvas anyway');
                this.updateCanvasWithImage(file);
                this.displayMessage(`Backend error: ${errorMessage}. Image displayed on canvas.`, 'error');
                return;
            }

            const data = await response.json();
            console.log('Success response:', data);
            this.displayImageInfo(data);
            
            // Check if we received base64 PNG data and update canvas
            if (data.mask_png_data) {
                this.updateCanvasWithBase64PNG(data.mask_png_data);
            } else {
                // Fallback to original image if no mask data
                this.updateCanvasWithImage(file);
            }
            
            // Call input3DModels with new dimensions and mask_points if available
            if (data.width && data.height) {
                if (data.mask_points) {
                }
                this.midsection_data = data;

                const graph = new MaskPointsGraph(data, 'midsection_mask_points', 'figure_ref');
                //this.callInput3DModels(data.mask_width, data.mask_height, data.mask_points);
            }
            
        } catch (error) {
            console.error('Error details:', error);
            
            // Even if backend fails, try to display the image
            try {
                this.updateCanvasWithImage(file);
                this.displayMessage('Backend connection failed, but image is displayed on canvas. File size: ' + (file.size / 1024).toFixed(2) + ' KB', 'error');
            } catch (canvasError) {
                console.error('Canvas update also failed:', canvasError);
                this.displayMessage('Error processing image: ' + error.message, 'error');
            }
            
            // Check if backend is running
            this.checkBackendStatus();
        }
    }

    async uploadProfileFileToBackend(file) {
        try {
            const formData = new FormData();
            formData.append('file', file);

            console.log('Uploading file:', file.name, 'Size:', file.size, 'bytes');

            const response = await fetch(`${this.backendUrl}/api/upload_profile`, {
                method: 'POST',
                body: formData
            });

            console.log('Response status:', response.status);
            console.log('Response headers:', response.headers);

            if (!response.ok) {
                // Try to get error details from response
                let errorMessage = `HTTP error! status: ${response.status}`;
                try {
                    const errorData = await response.text();
                    console.log('Error response body:', errorData);
                    
                    // Try to parse as JSON for better error message
                    try {
                        const errorJson = JSON.parse(errorData);
                        if (errorJson.message) {
                            errorMessage = errorJson.message;
                        }
                    } catch (e) {
                        errorMessage += ` - ${errorData}`;
                    }
                } catch (e) {
                    console.log('Could not read error response body');
                }
                
                // If backend fails, still show the image on canvas
                console.log('Backend failed, but displaying image on canvas anyway');
                this.updateCanvasWithImage(file);
                this.displayMessage(`Backend error: ${errorMessage}. Image displayed on canvas.`, 'error');
                return;
            }

            const data = await response.json();
            console.log('Success response:', data);
            this.displayImageInfo(data);
            
            // Check if we received base64 PNG data and update canvas
            if (data.mask_png_data) {
                this.updateCanvasWithBase64PNG(data.mask_png_data);
            } else {
                // Fallback to original image if no mask data
                this.updateCanvasWithImage(file);
            }
            
            // Call input3DModels with new dimensions and mask_points if available
            if (data.width && data.height) {
                // Convert mask points from 1024x1024 coordinates back to original dimensions
                if (data.mask_points) {
                }
                this.profile_data = data;
                const graph = new MaskPointsGraph(this.profile_data, 'profile_mask_points', 'figure_ref');
                //this.callInput3DModels(data.mask_width, data.mask_height, data.mask_points);
            }
            
        } catch (error) {
            console.error('Error details:', error);
            
            // Even if backend fails, try to display the image
            try {
                this.updateCanvasWithImage(file);
                this.displayMessage('Backend connection failed, but image is displayed on canvas. File size: ' + (file.size / 1024).toFixed(2) + ' KB', 'error');
            } catch (canvasError) {
                console.error('Canvas update also failed:', canvasError);
                this.displayMessage('Error processing image: ' + error.message, 'error');
            }
            
            // Check if backend is running
            this.checkBackendStatus();
        }
    }

    
    async uploadTopViewFileToBackend(file) {
        try {
            const formData = new FormData();
            formData.append('file', file);

            console.log('Uploading file:', file.name, 'Size:', file.size, 'bytes');

            const response = await fetch(`${this.backendUrl}/api/upload_profile`, {
                method: 'POST',
                body: formData
            });

            console.log('Response status:', response.status);
            console.log('Response headers:', response.headers);

            if (!response.ok) {
                // Try to get error details from response
                let errorMessage = `HTTP error! status: ${response.status}`;
                try {
                    const errorData = await response.text();
                    console.log('Error response body:', errorData);
                    
                    // Try to parse as JSON for better error message
                    try {
                        const errorJson = JSON.parse(errorData);
                        if (errorJson.message) {
                            errorMessage = errorJson.message;
                        }
                    } catch (e) {
                        errorMessage += ` - ${errorData}`;
                    }
                } catch (e) {
                    console.log('Could not read error response body');
                }
                
                // If backend fails, still show the image on canvas
                console.log('Backend failed, but displaying image on canvas anyway');
                this.updateCanvasWithImage(file);
                this.displayMessage(`Backend error: ${errorMessage}. Image displayed on canvas.`, 'error');
                return;
            }

            const data = await response.json();
            console.log('Success response:', data);
            this.displayImageInfo(data);
            
            // Check if we received base64 PNG data and update canvas
            if (data.mask_png_data) {
                this.updateCanvasWithBase64PNG(data.mask_png_data);
            } else {
                // Fallback to original image if no mask data
                this.updateCanvasWithImage(file);
            }
            
            // Call input3DModels with new dimensions and mask_points if available
            if (data.width && data.height) {
                // Convert mask points from 1024x1024 coordinates back to original dimensions
                if (data.mask_points) {
                }
                this.topview_data = data;
                const graph = new MaskPointsGraph(this.topview_data, 'topview_mask_points', 'figure_ref');
                //this.callInput3DModels(data.mask_width, data.mask_height, data.mask_points);
            }
            
        } catch (error) {
            console.error('Error details:', error);
            
            // Even if backend fails, try to display the image
            try {
                this.updateCanvasWithImage(file);
                this.displayMessage('Backend connection failed, but image is displayed on canvas. File size: ' + (file.size / 1024).toFixed(2) + ' KB', 'error');
            } catch (canvasError) {
                console.error('Canvas update also failed:', canvasError);
                this.displayMessage('Error processing image: ' + error.message, 'error');
            }
            
            // Check if backend is running
            this.checkBackendStatus();
        }
    }

    async checkBackendStatus() {
        try {
            const response = await fetch(`${this.backendUrl}/api/message`);
            if (response.ok) {
                console.log('Backend is running and accessible');
            } else {
                console.error('Backend responded with error status:', response.status);
            }
        } catch (error) {
            console.error('Backend connection failed. Make sure Flask server is running on port 5000');
            this.displayMessage('Backend server is not running. Please start the Flask server.', 'error');
        }
    }

    updateCanvasWithBase64PNG(base64Data) {
        const canvas = document.getElementById('the-canvas');
        if (!canvas) {
            console.error('Canvas element not found');
            return;
        }

        // Check if canvas already has content
        if (typeof window.imagePages !== 'undefined' && window.imagePages.length > 0) {
            // Add current canvas content to pages if it's not empty
            if (typeof addCurrentCanvasToPages === 'function') {
                addCurrentCanvasToPages();
            }
        }

        const ctx = canvas.getContext('2d');
        const img = new Image();

        img.onload = () => {
            // Calculate aspect ratio to fit canvas properly
            const maxWidth = 800; // Maximum width for display
            const maxHeight = 600; // Maximum height for display
            
            let { width, height } = img;
            
            // Scale down if image is too large
            if (width > maxWidth || height > maxHeight) {
                const ratio = Math.min(maxWidth / width, maxHeight / height);
                width = width * ratio;
                height = height * ratio;
            }
            
            // Set canvas size
            canvas.width = width;
            canvas.height = height;
            
            // Clear canvas and draw the image
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, width, height);
            
            // Add new image to pages
            if (typeof addImageToPages === 'function') {
                addImageToPages('base64', base64Data, width, height);
            }
            
            console.log('Base64 PNG image loaded and displayed on canvas');
        };

        img.onerror = () => {
            console.error('Error loading base64 PNG image');
            this.displayMessage('Error loading base64 PNG image to canvas', 'error');
        };

        // Set the base64 data as image source
        img.src = 'data:image/png;base64,' + base64Data;
    }

    updateCanvasWithImage(file, onComplete) {
        const canvas = document.getElementById('the-canvas');
        if (!canvas) {
            console.error('Canvas element not found');
            return;
        }

        // Check if canvas already has content
        if (typeof window.imagePages !== 'undefined' && window.imagePages.length > 0) {
            // Add current canvas content to pages if it's not empty
            if (typeof addCurrentCanvasToPages === 'function') {
                addCurrentCanvasToPages();
            }
        }

        const ctx = canvas.getContext('2d');
        const img = new Image();

        img.onload = () => {
            // Calculate aspect ratio to fit canvas properly
            const maxWidth = 800; // Maximum width for display
            const maxHeight = 600; // Maximum height for display
            
            let { width, height } = img;
            
            // Scale down if image is too large
            if (width > maxWidth || height > maxHeight) {
                const ratio = Math.min(maxWidth / width, maxHeight / height);
                width = width * ratio;
                height = height * ratio;
            }
            
            // Set canvas size
            canvas.width = width;
            canvas.height = height;
            
            // Clear canvas and draw the image
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, width, height);

            if (onComplete) onComplete(canvas, width, height);

            // Add new image to pages
            if (typeof addImageToPages === 'function') {
                addImageToPages('file', file, width, height);
            }

            console.log('Image loaded and displayed on canvas');

        };

        img.onerror = () => {
            console.error('Error loading image');
            this.displayMessage('Error loading image to canvas', 'error');
        };

        // Create object URL from file and load image
        const objectURL = URL.createObjectURL(file);
        img.src = objectURL;
    }

    drawSegmentationPoints(canvas, points, imageWidth, imageHeight, displayWidth, displayHeight) {
        const ctx = canvas.getContext('2d');
        const scaleX = displayWidth / imageWidth;
        const scaleY = displayHeight / imageHeight;
        const colors = { profile: '#ff4444', section: '#4488ff', top: '#44cc44' };
        for (const [name, pointStr] of Object.entries(points)) {
            if (!pointStr) continue;
            ctx.fillStyle = colors[name] || '#ffff00';
            for (const ps of pointStr.split(';')) {
                const [x, y] = ps.split(',').map(Number);
                ctx.beginPath();
                ctx.arc(x * scaleX, y * scaleY, 2, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    displayImageInfo(data) {
        const messageElement = document.getElementById('fileResponseMessage');
        if (!messageElement) return;

        if (data.points || data.details || data.profile || data.top || data.section) {
            const pointSummary = data.points ? JSON.stringify(data.points) : JSON.stringify({
                profile: data.profile || '',
                top: data.top || '',
                section: data.section || ''
            });
            const detailSummary = data.details ? JSON.stringify(data.details) : '';
            messageElement.innerHTML = `
                <strong>${data.message || 'GA extraction completed.'}</strong><br>
                ${data.filename ? `File: ${data.filename}<br>` : ''}
                <strong>Points:</strong> ${pointSummary}
                ${detailSummary ? `<br><strong>Details:</strong> ${detailSummary}` : ''}
            `;
            messageElement.className = 'info';
            return;
        }
        
        if (data.width && data.height) {
            messageElement.innerHTML = `
                <strong>Image Dimensions:</strong><br>
                Width: ${data.width} pixels<br>
                Height: ${data.height} pixels<br>
                <strong>File Size:</strong> ${data.file_size_kb || 'Unknown'} KB
                ${data.note ? '<br><em>' + data.note + '</em>' : ''}
            `;
            messageElement.className = 'success';
        } else if (data.message) {
            // If we have a message but no dimensions, show the message
            messageElement.textContent = data.message;
            messageElement.className = data.note ? 'error' : 'info';
        } else {
            // Fallback for incomplete data
            messageElement.textContent = 'Image uploaded but dimension information unavailable.';
            messageElement.className = 'info';
        }
    }

    displayMessage(message, type = 'info') {
        const messageElement = document.getElementById('fileResponseMessage');
        messageElement.textContent = message;
        messageElement.className = type;
    }

    // Method to test backend connection
    async testConnection() {
        try {
            const response = await fetch(`${this.backendUrl}/api/message`);
            const data = await response.json();
            console.log('Backend connection test:', data.message);
            return true;
        } catch (error) {
            console.error('Backend connection failed:', error);
            return false;
        }
    }

    getFormData(formId, inputId) {
        const form = document.getElementById(formId);
        const input = document.getElementById(inputId);
        
        if (!form || !input || !input.files[0]) {
            return null;
        }
        
        const file = input.files[0];
        return {
            file: file,
            fileName: file.name,
            fileSize: file.size,
            fileType: file.type
        };
    }



    displayPDFMaskImages(maskImages) {
        const container = document.getElementById('figure_ref');
        if (!container) return;
        container.innerHTML = '';
        container.style.cssText = 'width:100%;';

        const labels = { profile: 'Profile', top: 'Top View', section: 'Midsection' };
        for (const [prompt, b64] of Object.entries(maskImages)) {
            if (!b64) continue;
            const wrapper = document.createElement('div');
            wrapper.style.cssText = 'width:50%; margin-bottom:16px; text-align:center;';

            const label = document.createElement('div');
            label.textContent = labels[prompt] || prompt;
            label.style.cssText = 'font-weight:bold; font-size:18px; margin-bottom:6px;';

            const img = document.createElement('img');
            img.src = 'data:image/png;base64,' + b64;
            img.style.cssText = 'width:50%; height:auto; display:block; border:1px solid #ccc;';
            img.alt = prompt;

            wrapper.appendChild(label);
            wrapper.appendChild(img);
            container.appendChild(wrapper);
        }
    }

    callInput3DModels(width, height, shiplength, midsection_mask_points, profile_mask_points, topview_mask_points) {
        try {
            console.log('Calling input3DModels with combined data:', width, height, shiplength, midsection_mask_points, profile_mask_points, topview_mask_points);

            // Check if input3DModels function exists in global scope
            if (typeof window.input3DModels === 'function') {
                window.input3DModels(width, height, shiplength, midsection_mask_points, profile_mask_points, topview_mask_points);
                console.log('input3DModels called successfully with combined data');
            } else {
                console.log('input3DModels function not found in global scope');

            }
        } catch (error) {
            console.error('Error calling input3DModels:', error);
        }
    }

    // offsetTable: Array<{ x: number, y: number|null, z: number }>
    //   x = station position (ship length axis)
    //   y = half-breadth (null to skip)
    //   z = waterline height from keel
    makeModelFromOffsetTable(offsetTable) {

        if (typeof window.buildModelFromOffsetTable === 'function') {
            window.buildModelFromOffsetTable(offsetTable);
            //window.visualizeOffsetTable(offsetTable);
        } else {
            console.warn('window.buildModelFromOffsetTable is not defined — wire it up in index.js.');
        }
    }
}

// Initialize the communication module when DOM is loaded
document.addEventListener('DOMContentLoaded', function() {
    window.pythonComm = new PythonCommunication();
    
    // Test backend connection on startup
    window.pythonComm.testConnection();
}); 