import Metal
guard let device = MTLCreateSystemDefaultDevice() else { fatalError("Metal device unavailable") }
print("Device",device.name)
for (w,h) in [(4096,4096),(2048,2048),(2048,1024),(1024,512),(512,512),(7,3),(1,9)] {
    for mip in [false,true] {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat:.rgba8Unorm, width:w, height:h, mipmapped:mip)
        d.storageMode = .shared
        d.usage = .shaderRead
        guard let texture = device.makeTexture(descriptor:d) else {fatalError("Texture allocation failed")}
        print(w,h,mip,texture.mipmapLevelCount,texture.allocatedSize)
    }
}
