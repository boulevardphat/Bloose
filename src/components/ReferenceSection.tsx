import React from 'react';
import { COMPARISON_METHODS, FAULT_PRESETS } from '../lib/presets';

export const ReferenceSection: React.FC = () => {
  return (
    <div className="flex flex-col gap-8">
      {/* Fault Behavior Summary Table (from PDF 2: Tóm tắt điều hành) */}
      <section id="comparison" className="bg-[#111419] border border-[#262C36]">
        <div className="px-5 py-4 border-b border-[#262C36]">
          <h2 className="font-display text-lg font-semibold text-[#ECEFF4]">
            Bảng đối chiếu trạng thái lỗi jack 3.5 mm
          </h2>
          <p className="text-xs text-[#9BA5B4] mt-1">
            Tổng hợp ảnh hưởng đến giọng chính Mid (L+R) và nhạc nền Side (L−R) theo hai tài liệu kỹ thuật TRS/TRRS.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="bg-[#0D1014] border-b border-[#262C36] text-[11px] font-mono text-[#9BA5B4]">
                <th className="py-3 px-5 font-medium">Lỗi jack · Fault</th>
                <th className="py-3 px-4 font-medium">Giọng chính (Center / Mid)</th>
                <th className="py-3 px-4 font-medium">Nhạc nền & Bè (Side)</th>
                <th className="py-3 px-5 font-medium">Cơ chế vật lý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#202630] text-xs">
              {FAULT_PRESETS.map((p) => (
                <tr key={p.id} className="hover:bg-[#151921] transition-colors">
                  <td className="py-3 px-5 font-medium text-[#ECEFF4] whitespace-nowrap">
                    {p.nameVi}{' '}
                    <span className="font-mono text-[11px] text-[#7C8798]">· {p.nameEn}</span>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[#E5A93B] whitespace-nowrap">
                    {p.centerImpact}
                  </td>
                  <td className="py-3 px-4 text-[#CBD5E1] whitespace-nowrap">{p.sideImpact}</td>
                  <td className="py-3 px-5 text-[#9BA5B4]">{p.shortNoteVi}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Benchmark Comparison Table (from PDF 1: Tính khả thi) */}
      <section id="reference" className="bg-[#111419] border border-[#262C36]">
        <div className="px-5 py-4 border-b border-[#262C36]">
          <h2 className="font-display text-lg font-semibold text-[#ECEFF4]">
            So sánh với các phương pháp khác & USB-C / Lightning
          </h2>
          <p className="text-xs text-[#9BA5B4] mt-1">
            Đánh giá độ trung thực, giới hạn vật lý giữa mô phỏng DSP cảm nhận và đo đạc mạch thực nghiệm.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="bg-[#0D1014] border-b border-[#262C36] text-[11px] font-mono text-[#9BA5B4]">
                <th className="py-3 px-5 font-medium">Phương pháp</th>
                <th className="py-3 px-4 font-medium">Nguyên lý</th>
                <th className="py-3 px-4 font-medium">Ưu điểm</th>
                <th className="py-3 px-5 font-medium">Giới hạn</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#202630] text-xs">
              {COMPARISON_METHODS.map((row) => (
                <tr
                  key={row.method}
                  className={
                    row.highlight
                      ? 'bg-[#19150E] hover:bg-[#1F1A11] transition-colors'
                      : 'hover:bg-[#151921] transition-colors'
                  }
                >
                  <td className="py-3 px-5 font-medium text-[#ECEFF4] whitespace-nowrap">
                    {row.method}
                    <div className="font-mono text-[11px] text-[#7C8798]">{row.methodEn}</div>
                  </td>
                  <td className="py-3 px-4 text-[#CBD5E1]">{row.principle}</td>
                  <td className="py-3 px-4 text-[#CBD5E1]">{row.pros}</td>
                  <td className="py-3 px-5 text-[#9BA5B4]">{row.cons}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
